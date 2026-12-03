import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Reminder, SharedTimer, Task } from '../types'
import { hhmm } from './blocks/clock'
import { DEFAULT_LENGTH, nextLength } from './blocks/timer'
import { cli, same } from './cli'

// The alarms and the timer, the mod's side: what they are and how they ring
// here. The board keeps them in your shared file (lib/alarms.mjs and
// lib/timer.mjs); hooks/sync.ts says when it changed, and the blocks
// (blocks/pixel.tsx, blocks/timer.tsx) draw them. Also the ring for a task
// flagged to ring when done.

// The clock's minute, written when it turns, so the clock redraws then and
// not on every poll; the alarm times; and the one ringing.
export const minute = atom({ plugin: 'modboard', key: 'minute' } as const, '')
export const alarms = atom({ plugin: 'modboard', key: 'alarms' } as const, [] as string[])
export const ringing = atom({ plugin: 'modboard', key: 'ringing' } as const, '')
// One-off alarms an agent set with board_alarm: each rings once, then goes.
export const reminders = atom({ plugin: 'modboard', key: 'reminders' } as const, [] as Reminder[])
// The tasks seen done at the last read of each board, by the board's folder;
// a board not in it hasn't been read yet (see ringFinished). Kept per board,
// since every session shares this: one opening another project's board (or a
// fresh empty one) must not make this board's old done tasks look new.
const seenDone = atom({ plugin: 'modboard', key: 'seenDoneByBoard' } as const, {} as Record<string, string[]>)
// The timer every board shares (board timer, lib/timer.mjs), as last read;
// the length the Timer's button is on (kept between sessions); and the
// second, ticked only while a timer runs, so the countdown redraws.
export const timer = atom({ plugin: 'modboard', key: 'timer' } as const, null as SharedTimer | null)
export const timerLength = atom({ plugin: 'modboard', key: 'timerLength' } as const, DEFAULT_LENGTH)
export const second = atom({ plugin: 'modboard', key: 'second' } as const, 0)

export const TICK_MS = 5_000
const RING_MS = 60_000
// An agent may ring now at most this often, so a chatty one can't drown you.
const AGENT_RING_MS = 60_000
// A ring that isn't a set time (a task done, an agent ringing now) chimes
// this many times and stops.
const CHIMES = 3
const ALARM_SOUND = 'hooks/sounds/alarm.wav'

// ── The alarm ───────────────────────────────────────────────────────────────
// Set in /config (`alarm`) or with /board alarm 7:30; the times set with the
// command are kept between sessions, until `alarm` is changed in /config.

let alarmSetting = ''
export const setAlarmSetting = (text: string) => void (alarmSetting = text)
let stopSound: AbortController | null = null

// Which chat sounds an alarm (lib/alarms.mjs, Which chat rings): the one the
// person last used. Every chat shows it on the clock; only that one plays it,
// toasts and notifies. This session's id, and when it last said it was used.
let sessionId = ''
export const setAlarmSession = (id: string) => void (sessionId = id)
let activeSaid = -Infinity
const ACTIVE_SAY_MS = 30_000
// The board's active chat as last read, and the day's ring this chat shows
// ("2026-12-04 06:00"), so a stop anywhere ends it here too.
let activeChat: string | null = null
let ringingKey = ''

// The person used this chat: a prompt, a press, /board. Said to the board at
// most every 30 s, since they type often and it changes nothing in between.
export async function markActive($: EngineInterface, now?: number) {
  if (!sessionId) return
  const ms = now ?? (await $.clock.now())
  if (activeChat === sessionId && ms - activeSaid < ACTIVE_SAY_MS) return
  activeSaid = ms
  const out = await cli($, ['alarm', '--active', sessionId]).catch(() => null)
  if (out?.ok) activeChat = sessionId
}

// This chat is closing: another takes the ring.
export async function leaveActive($: EngineInterface) {
  if (sessionId) await cli($, ['alarm', '--leave', sessionId]).catch(() => {})
}

// Today's ring of this minute, as the board keys it: "2026-12-04 06:00".
const ringKeyAt = (ms: number) => {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${hhmm(ms)}`
}

// This chat sounds what rings now: it is the active one, or there is none.
const sounds = () => !activeChat || activeChat === sessionId

// "7:30", "07:30", "7:30pm", "19:30" → "07:30"; anything else → undefined.
export function alarmTime(text: string) {
  const m = text.trim().toLowerCase().replace(/\s*:\s*/, ':').match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/)
  if (!m) return undefined
  let h = Number(m[1])
  const min = Number(m[2] ?? '0')
  if (m[3]) {
    if (h < 1 || h > 12) return undefined
    h = (h % 12) + (m[3] === 'pm' ? 12 : 0)
  }
  if (h > 23 || min > 59) return undefined
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

const alarmList = (text: string) => [...new Set(text.split(',').map(alarmTime).filter((t): t is string => !!t))].sort()

// The alarms are shared with every board page (the browser, Codex, Claude
// Desktop, Antigravity) through the board's own file (board alarm, in
// lib/alarms.mjs): one set on a page shows and rings here, and one set here
// rings there. While the board answers, its file is the list and this
// session's store only a copy; a board that can't answer leaves the store.
let shared = false
let sharedTimes: string[] = []
// The days a shared time rings on (0 is Sunday), from the board's file; a
// time without an entry rings every day.
let sharedDays: Record<string, number[]> = {}
const ringsToday = (at: string, ms: number) => {
  const d = sharedDays[at]
  return !Array.isArray(d) || !d.length || d.includes(new Date(ms).getDay())
}

type SharedAlarms = {
  times: string[]
  days?: Record<string, number[]>
  once: { at: string; note: string; due: number }[]
  rang?: { key: string; stopped: boolean } | null
  active?: string | null
}
async function readShared($: EngineInterface): Promise<SharedAlarms | null> {
  const out = await cli($, ['alarm', '--json']).catch(() => null)
  if (!out?.ok) return null
  try {
    const v = JSON.parse(out.text)
    return Array.isArray(v?.times) && Array.isArray(v?.once) ? v : null
  } catch {
    return null
  }
}

// The board's list, into this session's: on start, and as each minute turns.
export async function pullAlarms($: EngineInterface) {
  const v = await readShared($)
  shared = !!v
  if (!v) return
  sharedTimes = alarmList(v.times.join(','))
  sharedDays = v.days && typeof v.days === 'object' ? v.days : {}
  activeChat = typeof v.active === 'string' ? v.active : null
  // Stopped in another chat or on a board page: quiet here too.
  if (ringingKey && v.rang?.key === ringingKey && v.rang.stopped) await stopAlarm($)
  // Ringing in the chat in use, this minute, and not shown here yet: shown
  // here too, quietly, with its stop.
  else if (v.rang && !v.rang.stopped && !ringingKey && v.rang.key === ringKeyAt(await $.clock.now()))
    void ring($, v.rang.key.slice(11), '', { loop: true, quiet: true, key: v.rang.key })
  if (!same(await read($, alarms), sharedTimes)) await update($, alarms, () => sharedTimes)
  const once = v.once.filter(r => alarmTime(r.at)).map(r => ({ at: alarmTime(r.at)!, note: String(r.note ?? ''), due: Number(r.due) }))
  if (!same(await read($, reminders), once)) await update($, reminders, () => once)
}

export async function loadAlarms($: EngineInterface) {
  const kept: any = await $.store.get('alarms').catch(() => undefined)
  const times = kept && kept.from === alarmSetting && Array.isArray(kept.times) ? alarmList(kept.times.join(',')) : alarmList(alarmSetting)
  await update($, alarms, () => times)
  const v = await readShared($)
  if (!v) return
  shared = true
  sharedTimes = alarmList(v.times.join(','))
  // The `alarm` setting in /config, changed since: it sets the times. Else
  // the board's list, with any this session kept from before it was shared.
  const changed = kept ? kept.from !== alarmSetting : !!alarmSetting.trim()
  await saveAlarms($, changed ? times : [...new Set([...sharedTimes, ...(kept?.from === alarmSetting && !kept.shared ? times : [])])].sort())
}

async function saveAlarms($: EngineInterface, times: string[]) {
  await update($, alarms, () => times)
  await $.store.set('alarms', { from: alarmSetting, times, ...(shared ? { shared: true } : {}) }).catch(() => $.ui.toast('board: could not save the alarm'))
  if (!shared) return
  const gone = sharedTimes.filter(t => !times.includes(t))
  if (gone.length) await cli($, ['alarm', 'off', gone.join(',')])
  // The /config times repeat every day; a bare time on the board rings once.
  for (const t of times.filter(t => !sharedTimes.includes(t))) await cli($, ['alarm', t, '--days', 'daily'])
  sharedTimes = times
}

// Rings: `shown` on the clock and in a toast, `told` in the notification.
// A set time chimes for a minute; anything else chimes a few times. Either
// stays on the clock a minute, unless stopped first.
// `quiet`: shown on the clock alone, for a chat that isn't the one in use.
async function ring($: EngineInterface, shown: string, told: string, { loop, quiet = false, key = '' }: { loop: boolean; quiet?: boolean; key?: string }) {
  await update($, ringing, () => shown)
  stopSound?.abort()
  const stop = (stopSound = new AbortController())
  ringingKey = key
  if (!quiet) {
    $.ui.toast(`⏰ ${shown}`)
    $.ui.notify(told, { title: '⏰ modboard', key: `alarm-${shown}` }).catch(() => {})
  }
  if (quiet) {
    // Shown on the clock, with its stop; the chat in use plays it.
  } else if (loop) $.audio.play({ asset: ALARM_SOUND }, { shouldLoop: true, signal: stop.signal }).catch(() => {})
  else
    void (async () => {
      for (let i = 0; i < CHIMES && !stop.signal.aborted; i++) await $.audio.play({ asset: ALARM_SOUND }).catch(() => {})
    })()
  // A host with no clock rings until stopped, as a looping alarm does.
  if (!(await $.clock.sleep(RING_MS).then(() => true, () => false))) return
  if (stopSound === stop) await stopAlarm($)
}

// A daily alarm's minute: asked of the board first, which says whether it
// was stopped already and whether this chat sounds it. A board that can't
// answer leaves it to this chat.
async function ringAt($: EngineInterface, at: string) {
  if (!shared) return ring($, at, `It's ${at}.`, { loop: true })
  const out = await cli($, ['alarm', '--ring', at, '--by', sessionId, '--json']).catch(() => null)
  let claim = { key: '', stopped: false, sound: true }
  try {
    if (out?.ok) claim = { ...claim, ...JSON.parse(out.text) }
  } catch {}
  if (claim.stopped) return
  return ring($, at, `It's ${at}.`, { loop: true, quiet: !claim.sound, key: claim.key })
}

async function saveReminders($: EngineInterface, list: Reminder[]) {
  await update($, reminders, () => list)
  await $.store.set('reminders', list).catch(() => {})
}

export async function loadReminders($: EngineInterface) {
  if (shared) return pullAlarms($)
  const kept: any = await $.store.get('reminders').catch(() => undefined)
  const list = Array.isArray(kept)
    ? kept
        .filter((r: any) => r && typeof r.at === 'string' && alarmTime(r.at))
        .map((r: any) => ({ at: alarmTime(r.at)!, note: String(r.note ?? ''), ...(typeof r.due === 'number' ? { due: r.due } : {}) }))
    : []
  await update($, reminders, () => list)
}

// A task flagged to ring (board add --ring, board ring <id>) that turned done
// since the last read rings, whoever finished it: Claude, Codex or a person.
// Null until the first read, so tasks done before this session stay quiet.
// Kept in the session's state, not the module: a reload (an edit, or a board
// written inside a --plugin-dir folder) would otherwise forget it, and a task
// done across the reload would never ring.
export async function ringFinished($: EngineInterface, list: Task[], board: string) {
  const done = list.filter(t => t.status === 'done').map(t => t.id)
  const before = (await read($, seenDone))[board]
  if (!before || !same(before, done)) await update($, seenDone, all => ({ ...all, [board]: done }))
  if (!before) return
  for (const t of list)
    if (t.ring && t.status === 'done' && !before.includes(t.id)) {
      const by = t.notes.at(-1)?.by
      void ring($, `${t.id} done · ${t.title}`, `${t.id} done: ${t.title}${by ? ` (by ${by})` : ''}`, { loop: false })
    }
}

// An agent's "1:30" with no am or pm: whichever of 01:30 and 13:30 comes
// next, since a one-off alarm means the next one. "13:30", "01:30", "0:15"
// and "6pm" say which already. (Your own /board alarm times repeat daily, on the
// 24-hour clock.)
function soonest(text: string, now: number) {
  const at = alarmTime(text)
  const bare = text.trim().match(/^([1-9]|1[0-2])(?::\d{2})?$/)
  if (!at || !bare) return at
  const [h, m] = at.split(':').map(Number) as [number, number]
  const other = `${String((h + 12) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  const nowAt = hhmm(now)
  // Minutes from now until each, wrapping past midnight; the nearer wins.
  const until = (t: string) => {
    const [th, tm] = t.split(':').map(Number) as [number, number]
    const [nh, nm] = nowAt.split(':').map(Number) as [number, number]
    return (th * 60 + tm - (nh * 60 + nm) + 24 * 60) % (24 * 60) || 24 * 60
  }
  return until(at) <= until(other) ? at : other
}

// The next time the clock reads `at`, from now, in ms.
function dueAt(at: string, now: number) {
  const [h, m] = at.split(':').map(Number) as [number, number]
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  if (d.getTime() <= now) d.setDate(d.getDate() + 1)
  return d.getTime()
}

// A one-off alarm whose time passed this long ago (the machine slept, or no
// session was open) is missed: said in a toast, not rung late.
const MISSED_MS = 60 * 60_000

let lastAgentRing = -Infinity

// The board_alarm tool: ring now, at a time, or in some minutes; always with
// a note saying why.
export async function agentAlarm($: EngineInterface, input: { note?: unknown; at?: unknown; inMinutes?: unknown }) {
  const note = typeof input.note === 'string' ? input.note.trim() : ''
  if (!note) return 'error: board_alarm needs a note saying why the person should look'
  const now = await $.clock.now()
  // `due` stays undefined for now. In minutes is counted from now, not read
  // back off the clock: a day from now reads the same time as now.
  let at: string | undefined
  let due: number | undefined
  let mins: number | undefined
  if (input.at !== undefined && input.at !== '') {
    at = soonest(String(input.at), now)
    if (!at) return `error: "${input.at}" is not a time; give HH:MM (18:00) or 6pm`
    if (at !== hhmm(now)) due = dueAt(at, now)
  } else if (input.inMinutes !== undefined) {
    const m = Number(input.inMinutes)
    if (!Number.isFinite(m) || m < 0 || m > 24 * 60) return 'error: inMinutes is a number of minutes, up to a day'
    if (m >= 1) {
      mins = Math.round(m)
      due = now + mins * 60_000
      at = hhmm(due)
    }
  }
  if (due === undefined || at === undefined) {
    if (now - lastAgentRing < AGENT_RING_MS)
      return `error: the alarm rang ${Math.round((now - lastAgentRing) / 1000)} s ago; ring only for what needs the person, and not twice in a minute`
    lastAgentRing = now
    void ring($, note, note, { loop: false })
    return `rang the alarm: ${note}`
  }
  if (shared) {
    // Into the board's list, for the first board or session open then.
    // In minutes goes as minutes: as a clock time, a day from now would read as now.
    const out = await cli($, ['alarm', '--note', note, ...(mins !== undefined ? ['--in', String(mins)] : ['--at', at])])
    if (!out.ok) return `error: ${out.text.replace(/^board: /, '')}`
    await pullAlarms($)
    return `the alarm rings once at ${at}: ${note}`
  }
  await saveReminders($, [...(await read($, reminders)), { at, note, due }])
  return `the alarm rings once at ${at}: ${note}`
}

// ── The timer ───────────────────────────────────────────────────────────────
// The board's file is the timer: read every few seconds (a page or an agent
// may start one), counted down every second here while it runs, and rung
// here when this session saw it run out. One that ran out while no session
// was open only says so.
let timerWatched = 0
let timerRang = 0
let timerDrawnUp = 0

export async function pullTimer($: EngineInterface) {
  const out = await cli($, ['timer', '--json']).catch(() => null)
  if (!out?.ok) return
  let t: SharedTimer | null = null
  try {
    const v = JSON.parse(out.text)?.timer
    if (v && Number.isFinite(v.endsAt) && Number.isFinite(v.min)) t = { endsAt: v.endsAt, min: v.min, ...(v.note ? { note: String(v.note) } : {}) }
  } catch {
    return
  }
  const was = await read($, timer)
  if (JSON.stringify(was) !== JSON.stringify(t)) await update($, timer, () => t)
}

export async function timerTick($: EngineInterface) {
  const t = await read($, timer)
  if (!t) return
  const ms = await $.clock.now()
  if (t.endsAt > ms) {
    timerWatched = t.endsAt
    return void update($, second, () => Math.floor(ms / 1000))
  }
  // Up: drawn so once, whether or not this session watched it run.
  if (timerDrawnUp !== t.endsAt) {
    timerDrawnUp = t.endsAt
    await update($, second, () => Math.floor(ms / 1000))
  }
  if (timerWatched === t.endsAt && timerRang !== t.endsAt) {
    timerRang = t.endsAt
    // The first display to ask rings it (lib/timer.mjs takeRing); a board
    // that can't answer leaves it to this one.
    const out = await cli($, ['timer', '--take', String(t.endsAt), '--json']).catch(() => null)
    let mine = true
    try {
      if (out?.ok) mine = JSON.parse(out.text)?.ring === true
    } catch {}
    if (!mine) return
    const up = `${t.min} min up${t.note ? ` · ${t.note}` : ''}`
    void ring($, up, `Timer: ${up}`, { loop: false })
  }
}

export async function startTimer($: EngineInterface, minutes: number, note = '') {
  const out = await cli($, ['timer', String(minutes), ...(note ? ['--note', note] : [])])
  if (!out.ok) return out.text.replace(/^board: /, '')
  await pullTimer($)
  return ''
}

export async function stopTimer($: EngineInterface) {
  await update($, timer, () => null)
  await cli($, ['timer', 'off'])
  await pullTimer($)
}

// The board_timer tool: start the person's timer, or stop it.
export async function agentTimer($: EngineInterface, input: { minutes?: unknown; note?: unknown; off?: unknown }) {
  if (input.off === true) {
    await stopTimer($)
    return 'the timer is stopped, on every board'
  }
  const m = Number(input.minutes)
  if (!Number.isInteger(m) || m < 1 || m > 600) return 'error: minutes is a whole number, 1 to 600; or give off: true to stop it'
  const note = typeof input.note === 'string' ? input.note.trim() : ''
  const failed = await startTimer($, m, note)
  return failed ? `error: ${failed}` : `the timer runs ${m} min, on every board and here${note ? `: ${note}` : ''}`
}

export async function stopAlarm($: EngineInterface) {
  stopSound?.abort()
  stopSound = null
  ringingKey = ''
  await update($, ringing, () => '')
}

// The person's stop: here, and on every chat and board page showing it.
export async function stopAlarmEverywhere($: EngineInterface) {
  const key = ringingKey
  await stopAlarm($)
  if (key) await cli($, ['alarm', '--stop', key]).catch(() => {})
}

// Every few seconds: when the minute turns, the clock redraws, and an alarm
// set for it rings.
export async function tick($: EngineInterface) {
  const ms = await $.clock.now()
  const now = hhmm(ms)
  // While it rings, the board is asked every tick whether another chat or a
  // board page stopped it: sync's file watch says so sooner, where it can
  // watch the file, but this doesn't wait on it.
  if (ringingKey) await pullAlarms($)
  const seen = await read($, minute)
  if (seen === now) return
  await update($, minute, () => now)
  // A daily time rings as its minute turns, not when a session opens inside
  // it: a chat opened at 07:30 would ring an alarm already stopped in
  // another, as the board page already knows not to. One-offs still ring:
  // they are taken from the list, so only once.
  const daily = seen !== ''
  await pullAlarms($)
  if (shared) {
    // The board's one-offs are taken from its list, so a board page open
    // too doesn't ring them again (and one it rang first is gone).
    // Only the chat in use takes them, so they sound where the person is.
    if (sounds() && (await read($, reminders)).some(r => r.due !== undefined && r.due <= ms)) {
      const out = await cli($, ['alarm', '--take', '--json'])
      let taken: { due: Reminder[]; missed: Reminder[]; key?: string } = { due: [], missed: [] }
      try {
        if (out.ok) taken = JSON.parse(out.text)
      } catch {}
      await pullAlarms($)
      for (const r of taken.missed) $.ui.toast(`⏰ missed: ${r.at} · ${r.note} (this machine was asleep or closed)`)
      if (taken.due.length) {
        const note = taken.due.map(r => r.note).filter(Boolean).join(' · ')
        return void ring($, note ? `${now} · ${note}` : now, note || `It's ${now}.`, { loop: true, key: taken.key ?? '' })
      }
    }
    if (daily && (await read($, alarms)).includes(now) && ringsToday(now, ms)) void ringAt($, now)
    return
  }
  // One with a due time rings once it is reached, even if the minute itself
  // was slept through; one older than an hour was missed. One without (set
  // before due times) rings at its minute.
  const isDue = (r: Reminder) => (r.due !== undefined ? r.due <= ms : r.at === now)
  const isMissed = (r: Reminder) => r.due !== undefined && ms - r.due > MISSED_MS
  const all = await read($, reminders)
  const missed = all.filter(isMissed)
  const due = all.filter(r => isDue(r) && !isMissed(r))
  if (missed.length || due.length) await saveReminders($, (await read($, reminders)).filter(r => !isDue(r)))
  for (const r of missed) $.ui.toast(`⏰ missed: ${r.at} · ${r.note} (this machine was asleep or closed)`)
  if (due.length) {
    const note = due.map(r => r.note).filter(Boolean).join(' · ')
    return void ring($, note ? `${now} · ${note}` : now, note || `It's ${now}.`, { loop: true })
  }
  if (daily && (await read($, alarms)).includes(now)) void ringAt($, now)
}

// /board alarm 7:30 · /board alarm off · /board alarm off 7:30 · /board alarm
export async function alarmCommand($: EngineInterface, args: string) {
  const now = await read($, alarms)
  const words_ = args.trim().split(/\s+/).filter(Boolean)
  const once = await read($, reminders)
  const listed = (times: string[], ones = once) =>
    [times.length ? `Alarm set for ${times.join(', ')}, every day.` : ones.length ? '' : 'No alarm set.', ...ones.map(r => `Once at ${r.at}${r.note ? `: ${r.note}` : ''}`)].filter(Boolean).join('\n')
  if (!words_.length) return listed(now)
  if (words_[0] === 'off' || words_[0] === 'clear') {
    await stopAlarm($)
    if (words_.length === 1) {
      if (shared) await cli($, ['alarm', 'off'])
      sharedTimes = []
      await saveAlarms($, [])
      await saveReminders($, [])
      return 'Alarm off.'
    }
    const drop = alarmList(words_.slice(1).join(','))
    const left = now.filter(t => !drop.includes(t))
    // Off at a time clears a one-off at it too, on the board as here.
    if (shared && drop.length) await cli($, ['alarm', 'off', drop.join(',')])
    sharedTimes = sharedTimes.filter(t => !drop.includes(t))
    await saveAlarms($, left)
    const ones = once.filter(r => !drop.includes(r.at))
    await saveReminders($, ones)
    return listed(left, ones)
  }
  // A time rings once, at the next time the clock reads it. Days after it
  // (daily, weekdays, weekends, mon-fri, mon,wed,fri) make it repeat.
  const last = words_.at(-1)!
  const days = words_.length > 1 && DAYS.test(last) ? last.toLowerCase() : ''
  const said = (days ? words_.slice(0, -1) : words_).join(' ')
  const time = alarmTime(said)
  if (!time) return `board: "${said}" is not a time; try /board alarm 7:30, /board alarm 7:30pm, or /board alarm 7:30 daily to repeat`
  if (shared) {
    const out = await cli($, ['alarm', time, ...(days ? ['--days', days] : [])])
    if (!out.ok) return out.text
    await pullAlarms($)
    return listed(await read($, alarms), await read($, reminders))
  }
  if (days) {
    // Without the board's file, a repeating alarm here rings every day.
    const times = [...new Set([...now, time])].sort()
    await saveAlarms($, times)
    return listed(times)
  }
  const ms = await $.clock.now()
  const kept = once.filter(r => !(r.at === time && !r.note))
  const ones = [...kept, { at: time, note: '', due: dueAt(time, ms) }].sort((a, b) => (a.due ?? 0) - (b.due ?? 0))
  await saveReminders($, ones)
  return listed(now, ones)
}

// Days words, as the board reads them (lib/alarms.mjs parseDays).
const DAY = '(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*'
const DAYS = new RegExp(`^(?:daily|everyday|weekdays|weekends|${DAY}(?:[-,]${DAY})*)$`, 'i')

// ── What the pane reads, and the Timer's buttons ───────────────────────────
// This file alone holds the alarm and timer state; the pane asks for it here.
// Reading the minute and the second makes a drawing redraw as they turn.
export async function alarmState($: EngineInterface) {
  const [alarmsNow, ringingNow, remindersNow, timerNow, timerLengthNow] = await Promise.all([
    read($, alarms),
    read($, ringing),
    read($, reminders),
    read($, timer),
    read($, timerLength),
    read($, minute),
    read($, second),
  ])
  return { alarms: alarmsNow, ringing: ringingNow, reminders: remindersNow, timer: timerNow, timerLength: timerLengthNow }
}

// The length turns like To do's P0, one step a press, and is kept between
// sessions.
export async function nextTimerLength($: EngineInterface) {
  const to = nextLength(await read($, timerLength))
  await update($, timerLength, () => to)
  await $.store.set('timerLength', to).catch(() => {})
}

export async function loadTimerLength($: EngineInterface) {
  const kept = Number(await $.store.get('timerLength').catch(() => undefined))
  if (Number.isInteger(kept) && kept > 0) await update($, timerLength, () => kept)
}

// Start the timer at the length the button is on; '' or why it failed.
export async function startTimerNow($: EngineInterface) {
  return startTimer($, await read($, timerLength))
}

// /board timer 25 [what for] · /board timer off · /board timer: the same
// timer as the pane's buttons, the board page's and the agents'.
export async function timerCommand($: EngineInterface, args: string) {
  const [first, ...rest] = args.trim().split(/\s+/).filter(Boolean)
  if (!first) {
    const t = await read($, timer)
    if (!t) return 'No timer running. /board timer 25 starts one.'
    const left = Math.max(0, Math.round((t.endsAt - (await $.clock.now())) / 1000))
    const note = t.note ? ` · ${t.note}` : ''
    return left ? `Timer: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left of ${t.min} min${note}` : `Timer: ${t.min} min up${note}`
  }
  if (first === 'off' || first === 'stop' || first === 'clear') {
    await stopAlarm($)
    await stopTimer($)
    return 'Timer stopped.'
  }
  const m = Number(first.replace(/(m|min|mins|minutes?)$/i, ''))
  if (!Number.isInteger(m) || m < 1 || m > 600) return `board: "${first}" is not a number of minutes; try /board timer 25`
  const note = rest.join(' ')
  const failed = await startTimer($, m, note)
  return failed ? `board: ${failed}` : `Timer set: ${m} min${note ? ` · ${note}` : ''}.`
}

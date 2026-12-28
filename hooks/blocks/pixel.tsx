import { CAP, YELLOW } from './board'
import { timeLeft, timer as timerBlock } from './timer'
import { groupOpen } from './tasks'
import { hhmm } from './clock'
import { pressable, words, type Block, type Ctx } from './types'
import { age, conditions, degrees, weatherLines } from './weather'
import { PRESS } from './colours'

// Each digit three rows tall and three wide, in half blocks, so it is six
// pixels high.
const DIGITS: Record<string, [string, string, string]> = {
  '0': ['█▀█', '█ █', '█▄█'],
  '1': ['▀█ ', ' █ ', '▄█▄'],
  '2': ['▀▀█', '█▀▀', '█▄▄'],
  '3': ['▀▀█', ' ▀█', '▄▄█'],
  '4': ['█ █', '▀▀█', '  █'],
  '5': ['█▀▀', '▀▀█', '▄▄█'],
  '6': ['█▀▀', '█▀█', '█▄█'],
  '7': ['▀▀█', '  █', '  █'],
  '8': ['█▀█', '█▀█', '█▄█'],
  '9': ['█▀█', '▀▀█', '▄▄█'],
  ':': [' ', '▀', '▀'],
}

// "14:32" as three rows of pixel digits, a space between each.
export function pixels(text: string): [string, string, string] {
  const glyphs = [...text].map(ch => DIGITS[ch] ?? ['   ', '   ', '   '])
  return [0, 1, 2].map(row => glyphs.map(g => g[row]).join(' ')) as [string, string, string]
}

// The time the next alarm goes off, from now: the soonest of the day's
// times, or tomorrow's first once they have all passed.
export function nextAlarm(alarms: string[], now: number) {
  if (!alarms.length) return ''
  const at = hhmm(now)
  return [...alarms].sort().find(a => a > at) ?? [...alarms].sort()[0]!
}

// The gap between the digits and the column beside them.
const GAP = 6
// A pixel's side in the image, in CSS pixels: six of them are as tall as the
// three lines of text beside the digits, 20 each. A column there is about 8.
const PIXEL = 10
const COLUMN = 8

// The digits as one image, solid. Text there has space between its lines,
// which cut the digits into three. Each half block is a square pixel.
export function digitsSvg(rows: string[], ink: string) {
  const squares = rows.flatMap((row, y) =>
    [...row].flatMap((ch, x) => [...('█▀'.includes(ch) ? [`M${x} ${y * 2}h1v1h-1z`] : []), ...('█▄'.includes(ch) ? [`M${x} ${y * 2 + 1}h1v1h-1z`] : [])]),
  )
  const [w, h] = [rows[0]!.length, rows.length * 2]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * PIXEL}" height="${h * PIXEL}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><path fill="${ink}" d="${squares.join('')}"/></svg>`
}

function Digits({ ui: { Box, Text, Svg }, alertInk }: Ctx, text: string, alert: boolean) {
  const rows = pixels(text)
  if (Svg) return <Svg source={digitsSvg(rows, alert ? alertInk : CAP)} alt={text} width={rows[0].length * PIXEL} height={rows.length * 2 * PIXEL} />
  return rows.map(row => (
    <Text color={alert ? YELLOW : CAP} wrap="truncate">
      {row}
    </Text>
  ))
}

// Pressed to set an alarm, while none is set; to clear the one shown; and to
// say where you are, while no city is set.
const SET_ALARM = 'set alarm'
const CLEAR = 'clear'
const SET_CITY = 'set city'

// An alarm's note, unless it only says the time again ("Alarm set for 2 PM"
// beside 14:00): words left once times and alarm words are taken out.
export function noteFor(note: string | undefined) {
  if (!note) return ''
  const rest = note
    .toLowerCase()
    .replace(/\b\d{1,2}(:\d{2})?\s*(am|pm)?\b/g, ' ')
    .replace(/\b(alarm|alarms|set|for|at|to|a|an|the|reminder|remind|me|ring|rings|wake|up|o'?clock|today|tonight)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
  return rest ? note.trim() : ''
}

// A ringing alarm opens it.
const clockOpen = (c: Ctx) => !!c.ringing || groupOpen(c.groupsOpen, 'clock')

export const pixelClock: Block = {
  name: 'pixel-clock',
  label: 'Clock',
  about: 'time, weather and alarms',
  // The band is one line: the time plainly, then the alarm.
  band: ({ ui: { Text }, now, alarms, reminders, ringing }) => {
    if (ringing) return [words(Text, `⏰ ${ringing}`, { color: YELLOW, bold: true })]
    const next = nextAlarm([...alarms, ...reminders.map(r => r.at)], now)
    return [...(next ? [words(Text, `${hhmm(now)}  ⏰ ${next}`, { dimColor: true })] : []), words(Text, hhmm(now), { dimColor: true })]
  },
  open: clockOpen,

  // The digits, and beside them one column of three rows: the weather, the
  // conditions, the alarm. Too narrow for both, the column goes under them.
  // With the Timer inside (timerInClock), its row is under them; while it runs
  // the digits count it down, and the time is beside. A ringing alarm has the
  // digits first, and the timer waits in its row.
  pane: c => {
    const { now, weather, alarms, reminders, located, ringing, width, act, groupsOpen, timer, timerInClock } = c
    const { Box, Text, Button } = c.ui
    const left = timerInClock && timer ? timeLeft(timer, now) : ''
    const counting = left && !ringing ? left : ''
    const big = counting || hhmm(now)
    const all = [...new Set([...alarms, ...reminders.map(r => r.at)])]
    const next = nextAlarm(all, now)
    const why = noteFor(reminders.find(r => r.at === next)?.note)
    const alarm = ringing ? `⏰ ${ringing}` : next ? `⏰ ${next}${why ? ` · ${why}` : ''}${all.length > 1 ? ` · ${all.length} set` : ''}` : ''
    const outside = weather ? `${conditions(weather.code, weather.day).sign} ${degrees(weather.temp)}` : ''
    const [first, where, second] = counting
      ? [timer!.note ? `${timer!.note} · ${timer!.min} min` : `${timer!.min} min timer`, '', [`${hhmm(now)} now`, outside].filter(Boolean).join(' · ')]
      : weather
        ? weatherLines(weather, now)
        : [located ? 'no weather yet' : SET_CITY, '', '']
    const asksCity = first === SET_CITY && !weather && !counting
    // An old reading is grey, all of it.
    const old = !!weather && !counting && !!age(weather, now)
    const wide = Math.max(0, ...[first + (counting ? '  stop' : '') + (where ? `  ${where}` : ''), second, alarm + (ringing ? '  stop' : next ? `  ${CLEAR}` : '')].map(t => [...t].length))
    const digitsWide = c.ui.Svg ? Math.ceil((pixels(big)[0].length * PIXEL) / COLUMN) : pixels(big)[0].length
    const beside = width >= digitsWide + GAP + wide + 4
    const column = [
      asksCity ? (
        <Box>{pressable(c, 'city-set', () => act.setCity(), <Text color={PRESS}>{SET_CITY}</Text>)}</Box>
      ) : first ? (
        <Box>
          <Text bold={!old && (!!weather || !!counting)} dimColor={old || (!weather && !counting)} wrap="truncate">
            {first}
          </Text>
          {/* Grey: the temperature is what changes. Pressed, it asks for another city. */}
          {where ? (
            <Box marginLeft={2}>
              {pressable(c, 'city-set', () => act.setCity(), <Text dimColor wrap="truncate">{where}</Text>)}
            </Box>
          ) : null}
          {counting ? (
            <Box flexShrink={0} marginLeft={2}>
              {pressable(c, 'timer-stop', act.stopTimer, <Text color={PRESS}>stop</Text>)}
            </Box>
          ) : null}
        </Box>
      ) : null,
      second ? (
        <Text dimColor wrap="truncate">
          {second}
        </Text>
      ) : null,
      alarm ? (
        <Box>
          <Text bold={!!ringing} color={ringing ? YELLOW : undefined} dimColor={!ringing} wrap="truncate">
            {alarm}
          </Text>
          {ringing ? (
            <Box flexShrink={0} marginLeft={2}>
              <Button key="alarm-stop" plain onPress={() => act.stopAlarm()}>
                <Text bold color="success">stop</Text>
              </Button>
            </Box>
          ) : (
            <Box flexShrink={0} marginLeft={2}>
              {pressable(c, 'alarm-clear', () => act.clearAlarm(next), <Text color={PRESS}>{CLEAR}</Text>)}
            </Box>
          )}
        </Box>
      ) : counting ? null : (
        <Box>{pressable(c, 'alarm-set', () => act.setAlarm(), <Text color={PRESS}>{SET_ALARM}</Text>)}</Box>
      ),
    ]
    const digits = (
      <Box flexDirection="column" flexShrink={0}>
        {Digits(c, big, !!ringing)}
      </Box>
    )
    const content = beside ? (
      <Box gap={GAP}>
        {digits}
        <Box flexDirection="column">{column}</Box>
      </Box>
    ) : (
      <Box flexDirection="column">
        {digits}
        {column.some(Boolean) ? (
          <Box flexDirection="column" marginTop={1}>
            {column}
          </Box>
        ) : null}
      </Box>
    )
    // A heading like Limits: open, the digits under it; folded, one line with
    // the timer, the time, the weather and the alarm. A ringing alarm opens it.
    const open = clockOpen(c)
    const ran = timerInClock && timer ? (left ? `${left} left` : `${timer.min} min up`) : ''
    // The time is plain, to be read first. Only the timer has a colour: the
    // digits' orange while it runs, yellow once it waits to be cleared.
    const brief = [
      { text: ran, look: { color: left ? CAP : YELLOW } },
      { text: hhmm(now), look: {} },
      { text: outside, look: { dimColor: true } },
      { text: alarm, look: { dimColor: true } },
    ].filter(b => b.text)
    return (
      <Box flexDirection="column">
        <Box>
          <Button key="group-clock" plain onPress={() => act.toggleGroup('clock')}>
            <Text bold>{`${open ? '▾' : '▸'} Clock`}</Text>
          </Button>
          {!open ? (
            <Text wrap="truncate">
              {brief.flatMap(b => [<Text dimColor>{' · '}</Text>, <Text {...b.look}>{b.text}</Text>])}
            </Text>
          ) : null}
        </Box>
        {open ? (
          <Box flexDirection="column" marginTop={1} paddingLeft={2}>
            {content}
            {/* A whole line above the Timer: the desktop draws one row of space as half a line. */}
            {timerInClock && !counting ? <Box marginTop={c.surface === 'desktop' ? 2 : 1}>{timerBlock.pane!(c)}</Box> : null}
          </Box>
        ) : null}
      </Box>
    )
  },
}

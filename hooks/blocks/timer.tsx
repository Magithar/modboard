import type { SharedTimer } from '../../types'
import { YELLOW } from './board'
import { PRESS } from './colours'
import { pressable, words, type Block } from './types'

// The one countdown every board page and this mod share (lib/timer.mjs):
// started here, on a page, or by an agent (board_timer), it shows and rings
// on all of them. Here, as on the page, a length pressed starts it; `other`
// asks how many minutes.
export const LENGTHS = [5, 15, 25]
// What `other` offers, beside any number typed.
export const LONGER = [45, 60]

// "40", "40 min": the minutes meant, 1 to 600; 0 when it isn't that.
export function minutesOf(said: string) {
  const m = Number(/^(\d{1,3})\s*(?:m|mins?|minutes?)?$/i.exec(said.trim())?.[1] ?? 0)
  return m <= 600 ? m : 0
}

const two = (n: number) => String(n).padStart(2, '0')

// "14:52" while it runs, "" once it's up.
export function timeLeft(t: SharedTimer, now: number) {
  const left = Math.max(0, Math.round((t.endsAt - now) / 1000))
  return left ? `${two(Math.floor(left / 60))}:${two(left % 60)}` : ''
}

export const timer: Block = {
  name: 'timer',
  about: 'a countdown, the same on every board',
  band: ({ ui: { Text }, timer: t, now }) => {
    if (!t) return null
    const left = timeLeft(t, now)
    return left ? [words(Text, `⏱ ${left}`, { dimColor: true })] : [`⏱ ${t.min} min up`, '⏱ up'].map(up => words(Text, up, { color: YELLOW, bold: true }))
  },
  // One thing to do at a time: a length to start it, stop while it runs,
  // clear once it's up.
  pane: c => {
    const { timer: t, now, act } = c
    const { Box, Text } = c.ui
    const button = (key: string, text: string, press: () => unknown) => <Box flexShrink={0}>{pressable(c, key, press, <Text color={PRESS}>{text}</Text>)}</Box>
    if (!t)
      return (
        <Box flexWrap="wrap" columnGap={3}>
          <Text bold>Timer</Text>
          {LENGTHS.map(min => button(`timer-${min}`, `${min} min`, () => act.startTimer(min)))}
          {button('timer-other', 'other', act.askTimer)}
        </Box>
      )
    const left = timeLeft(t, now)
    const note = t.note ? ` · ${t.note}` : ''
    return (
      <Box gap={3}>
        <Box flexShrink={1}>
          <Text bold>Timer</Text>
          {left ? (
            <Text dimColor wrap="truncate">{` · ${left} of ${t.min} min${note}`}</Text>
          ) : (
            <Text wrap="truncate">
              <Text dimColor>{' · '}</Text>
              <Text bold color={YELLOW}>{`${t.min} min up`}</Text>
              <Text dimColor>{note}</Text>
            </Text>
          )}
        </Box>
        {left ? button('timer-stop', 'stop', act.stopTimer) : button('timer-clear', 'clear', act.stopTimer)}
      </Box>
    )
  },
}

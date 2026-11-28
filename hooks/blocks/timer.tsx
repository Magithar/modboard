import type { SharedTimer } from '../../types'
import { YELLOW } from './board'
import { words, type Block } from './types'

// The one countdown every board page and this mod share (lib/timer.mjs):
// started here, on a page, or by an agent (board_timer), it shows and rings
// on all of them. Here its length is a button, like To do's P0: each press
// turns to the next one; any other length, an agent sets.
export const LENGTHS = [5, 10, 15, 25, 45, 60]
export const DEFAULT_LENGTH = 15

// The length after this one, round again; one off the list (an agent's 40)
// turns to the next one up.
export function nextLength(min: number) {
  return LENGTHS.find(l => l > min) ?? LENGTHS[0]!
}

const two = (n: number) => String(n).padStart(2, '0')

// "14:52" while it runs, "" once it's up.
export function timeLeft(t: SharedTimer, now: number) {
  const left = Math.max(0, Math.round((t.endsAt - now) / 1000))
  return left ? `${two(Math.floor(left / 60))}:${two(left % 60)}` : ''
}

export const timer: Block = {
  name: 'timer',
  about: 'countdown, shared with the board page',
  band: ({ ui: { Text }, timer: t, now }) => {
    if (!t) return null
    const left = timeLeft(t, now)
    return left ? [words(Text, `⏱ ${left}`, { dimColor: true })] : [words(Text, '⏱ up', { color: YELLOW, bold: true })]
  },
  pane: ({ ui: { Box, Button, Text }, timer: t, timerLength, now, act }) => {
    const left = t ? timeLeft(t, now) : ''
    const note = t?.note ? ` · ${t.note}` : ''
    const state = !t ? (
      <Text dimColor>{' · not running'}</Text>
    ) : left ? (
      <Text dimColor>{` · ${left} of ${t.min} min${note}`}</Text>
    ) : (
      <Text>
        <Text dimColor>{' · '}</Text>
        <Text bold color={YELLOW}>{`${t.min} min up`}</Text>
        <Text dimColor>{note}</Text>
      </Text>
    )
    return (
      <Box gap={3}>
        <Box flexShrink={1}>
          <Text bold>Timer</Text>
          {state}
        </Box>
        {/* While it runs, only Stop: the length can't change under it. */}
        {left ? (
          <Button key="timer-stop" plain onPress={act.stopTimer}>
            <Text bold color="error">stop</Text>
          </Button>
        ) : (
          <Box gap={3} flexShrink={0}>
            <Button key="timer-length" plain onPress={act.nextTimerLength}>
              <Text bold>{`${timerLength} min`}</Text>
            </Button>
            <Button key="timer-start" plain onPress={act.startTimer}>
              <Text bold color="success">start</Text>
            </Button>
            {t ? (
              <Button key="timer-clear" plain onPress={act.stopTimer}>
                <Text bold>clear</Text>
              </Button>
            ) : null}
          </Box>
        )}
      </Box>
    )
  },
}

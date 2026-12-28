import type { Ctx } from './types'
import { YELLOW } from './board'
import { TRACK } from './colours'

// How the board draws "how full": a bar, for both the 5-hour limit and the
// context window, so the same idea always looks the same. The used part is in
// its tone, the rest dim, then the percent.

// Colour only when it asks something of you: yellow from 70%, red from 90%.
// With room left it stays plain. Theme colours, so they follow the terminal.
export const tone = (percent: number) => (percent >= 90 ? 'error' : percent >= 70 ? YELLOW : undefined)

export const CELLS = 10
const filled = (percent: number, cells: number) => Math.min(cells, Math.round((percent / 100) * cells))

// A bar's width in columns: its cells, a space, and "100%".
export const barWidth = (cells = CELLS) => cells + 5

// A bar's name, in a column every bar shares. One longer than it takes the
// room it needs.
export function BarName({ Box, Text }: Ctx['ui'], name: string) {
  return (
    <Box width={Math.max(10, name.length + 2)} flexShrink={0}>
      <Text dimColor>{name}</Text>
    </Box>
  )
}

// A bar with no figure: all track, and a dash where the percent goes.
export function NoBar({ Box, Text }: Ctx['ui']) {
  return (
    <Box flexShrink={0}>
      <Text color={TRACK} dimColor>{'▓'.repeat(CELLS)}</Text>
      <Box width={5} flexShrink={0} justifyContent="flex-end">
        <Text dimColor>–</Text>
      </Box>
    </Box>
  )
}

// The bar as Text pieces alone: what a Button may hold.
export function barParts({ Text }: Ctx['ui'], percent: number, cells = CELLS) {
  const color = tone(percent)
  return [
    <Text color={color}>{'▓'.repeat(filled(percent, cells))}</Text>,
    <Text color={TRACK} dimColor>{'░'.repeat(cells - filled(percent, cells))}</Text>,
    <Text color={color} dimColor={!color}>{` ${String(Math.round(percent)).padStart(3)}%`}</Text>,
  ]
}

// In a Box the percent gets a column of its own, right-aligned, so what comes
// after it lines up from row to row even where spaces are narrower than digits.
export function Bar(ui: Ctx['ui'], percent: number, cells = CELLS) {
  const color = tone(percent)
  // The rest in the same glyph as the used part, dimmed: the desktop pane draws
  // ░ narrower than ▓, so bars of one length would come out different lengths.
  const used = filled(percent, cells)
  return (
    <ui.Box flexShrink={0}>
      <ui.Text color={color}>{'▓'.repeat(used)}</ui.Text>
      <ui.Text color={TRACK} dimColor>{'▓'.repeat(cells - used)}</ui.Text>
      <ui.Box width={5} flexShrink={0} justifyContent="flex-end">
        <ui.Text color={color} dimColor={!color}>{`${Math.round(percent)}%`}</ui.Text>
      </ui.Box>
    </ui.Box>
  )
}

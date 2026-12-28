import type { Block, Ctx } from './types'
import { Bar, BarName, CELLS, NoBar, barParts, barWidth, tone } from './meter'

// On the line above the prompt, where no heading says Limits.
const LABEL: Record<string, string> = { five_hour: '5-hour limit', seven_day: 'weekly limit', spend_limit: 'spend limit' }
const SHORT: Record<string, string> = { five_hour: '5h', seven_day: 'wk', spend_limit: 'spend' }
// Under the Limits heading, and in it when folded: short, but still words.
const BRIEF: Record<string, string> = { five_hour: '5-hour', seven_day: 'weekly', spend_limit: 'spend' }
const label = (kind: string) => LABEL[kind] ?? kind
const pad = (n: number) => String(n).padStart(2, '0')
const brief = (kind: string) => BRIEF[kind] ?? kind
const capital = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`
// "resets 12:00", "resets tomorrow 09:00", "resets in 3d".
const resets = (iso: string, now: number) => {
  const d = new Date(iso)
  const days = Math.floor((d.getTime() - now) / 86_400_000)
  if (days >= 1) return `resets in ${days}d`
  const tomorrow = d.toDateString() !== new Date(now).toDateString()
  return `resets ${tomorrow ? 'tomorrow ' : ''}${pad(d.getHours())}:${pad(d.getMinutes())}`
}
// Its window reset since the reading, which comes with your next message: the
// figure is the old window's, so it isn't shown as this one's.
const over = (l: Ctx['usage']['limits'][number], now: number) => !!l.resetsAt && Date.parse(l.resetsAt) <= now

// The 5-hour and weekly windows, as Claude's own usage menu shows them.
const shown = (u: Ctx['usage']) => u.limits

// This session's plan usage, as a bar. In the band only once a window passes
// half, since below that it is noise; in the pane, each window with its reset.
export const usage: Block = {
  name: 'usage',
  label: 'Plan',
  about: '5-hour and weekly',
  band: ({ ui, usage: u, now }) => {
    const top = shown(u).filter(l => !over(l, now)).sort((a, b) => b.percentUsed - a.percentUsed)[0]
    if (!top || top.percentUsed < 50) return null
    const form = (name: string, cells: number) => ({
      tree: (
        <ui.Box gap={1}>
          <ui.Text dimColor wrap="truncate">
            {name}
          </ui.Text>
          <ui.Box flexShrink={0}>{barParts(ui, top.percentUsed, cells)}</ui.Box>
        </ui.Box>
      ),
      width: name.length + 1 + barWidth(cells),
    })
    return [form(label(top.kind), CELLS), form(SHORT[top.kind] ?? label(top.kind), 5)]
  },
  brief: ({ usage: u, now }) =>
    shown(u)
      .filter(l => !over(l, now))
      .map(l => ({ name: brief(l.kind), percent: l.percentUsed, ...(tone(l.percentUsed) && l.resetsAt ? { after: resets(l.resetsAt, now) } : {}) })),
  pane: ({ ui, usage: u, now }) => {
    const { Box, Text } = ui
    const limits = shown(u)
    if (!limits.length) return null
    return (
      <Box flexDirection="column">
        {limits.map(l => (
          <Box>
            {BarName(ui, capital(brief(l.kind)))}
            {over(l, now) ? NoBar(ui) : Bar(ui, l.percentUsed)}
            {l.resetsAt && (
              <Box marginLeft={3}>
                <Text dimColor>{over(l, now) ? 'reset' : resets(l.resetsAt, now)}</Text>
              </Box>
            )}
          </Box>
        ))}
      </Box>
    )
  },
}

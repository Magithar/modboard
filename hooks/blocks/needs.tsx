import type { Ctx } from './types'
import { apart, lineUnder, link } from './types'
import type { AskAbout, Task } from '../../types'
import { doneLine, fixOf } from './access'
import { takeUp } from './tasks'
import { called, CI_FAILED, handedOffBy, handoffWaiting } from './attention'
import { YELLOW } from './board'
import { PRESS } from './colours'

// Do I need to do anything? The first thing under the pane's title: only what
// waits on a person, worst first. Access to fix (not what can wait), a failed
// CI run, and work someone stopped partway. With nothing, one quiet line.
// Unfinished work past this many is counted: Tasks, below, lists it all.
const SHOWN = 3
// The commands an agent may run unasked, each with why that is a risk: this many, then how many more.
const REASONS = 3
const NAME_MAX = 20

type Need = { key: string; color: string; id?: string; text: string; detail?: string; why?: AskAbout[]; how?: string; by?: string; fix?: ReturnType<typeof fixOf>; copied?: boolean; task?: Task }

// What waits on you, from the board and from Access and CI, which are read for
// this even with their own blocks off. The line above the prompt counts it too.
export function waitsOnYou(c: Ctx) {
  const on = (id: string) => [...c.ready, ...c.watched].some(b => b.id === id)
  const access = on('access') ? c.readyValues.access : undefined
  const ci = on('ci') ? c.readyValues.ci : undefined
  const problems = (access?.access?.problems ?? []).filter(p => p.level !== 'tidy')
  const failed = ci?.state === 'ok' && CI_FAILED.test(ci.text) ? ci.text : ''
  const partway = c.tasks.filter(t => t.status === 'todo' && handoffWaiting(t))
  return { problems, failed, partway, count: problems.length + (failed ? 1 : 0) + partway.length, urgent: !!failed || problems.some(p => p.level === 'high') }
}

function reasons({ ui: { Box, Text } }: Ctx, why: AskAbout[]) {
  const shown = why.slice(0, REASONS)
  const wide = Math.min(NAME_MAX, Math.max(...shown.map(a => a.name.length))) + 2
  const more = why.length - shown.length
  return (
    <Box flexDirection="column">
      {shown.map(a => (
        <Box key={`why-${a.name}`} alignItems="flex-start">
          <Box width={wide} flexShrink={0} paddingRight={2}>
            <Text wrap="truncate">{a.name}</Text>
          </Box>
          <Box flexShrink={1}>
            <Text dimColor>{a.why}</Text>
          </Box>
        </Box>
      ))}
      {more > 0 ? <Text dimColor>{`and ${more} more`}</Text> : null}
    </Box>
  )
}

// `clear`: say so when there is nothing. Only where Tasks shows.
export function NeedsYou(c: Ctx, clear = false) {
  const { Box, Text } = c.ui
  const block = (id: string) => [...c.ready, ...c.watched].find(b => b.id === id)
  const { problems, failed, partway } = waitsOnYou(c)
  const needs: Need[] = [
    ...problems.map(p => {
      const key = `access:${p.agent} ${p.id}`
      const fix = fixOf(c, key, p)
      // Each command with its reason, where allowctl gives them; else its list of names.
      const why = p.ask?.some(a => a.why) ? p.ask : undefined
      return { key, color: p.level === 'high' ? 'error' : YELLOW, text: p.text, detail: why ? '' : p.detail, why, how: p.fix && (!fix || fix.said) ? p.fix : '', fix, copied: c.copied === key }
    }),
    // "failure · CI · 8 h ago": the workflow, and when.
    ...(failed ? [{ key: 'ci', color: 'error', text: failed.replace(/^\S+/, 'CI failed') }] : []),
    ...partway.slice(0, SHOWN).map(t => ({ key: t.id, color: YELLOW, id: t.id, text: t.title, by: `stopped partway${handedOffBy(t) ? ` by ${called(handedOffBy(t))}` : ''}`, task: t })),
  ]
  // Red first, each kind in its order.
  needs.sort((a, b) => Number(b.color === 'error') - Number(a.color === 'error'))
  // What was just fixed here, with its undo, in place of what it fixed.
  const done = c.asked
    ? doneLine(c, 'needs', `${c.asked.agent} will ask first${c.asked.about && ` about ${c.asked.about}`}, from your next session`, () => c.act.undoAskFirst())
    : null
  if (!needs.length && done) return <Box marginBottom={apart(c.surface)}>{done}</Box>
  if (!needs.length) {
    // Only what was checked can be clear, so it says what was: say nothing
    // until each check has answered, while one can't, or while the board
    // itself can't be read. One that is off, or has nothing here to read, is
    // left out of the claim (lib/needs.mjs, for the page, does the same).
    const standing = (id: 'ci' | 'access') => {
      const b = block(id)
      const v = c.readyValues[id]
      if (!b) return 'skipped'
      if (!v) return 'unknown'
      if (v.state === 'empty') return 'skipped'
      // Your own access block with no card says nothing this can check.
      if (v.state === 'ok') return id === 'access' && !v.access ? 'skipped' : 'checked'
      return b.quiet || b.watched ? 'skipped' : 'unknown'
    }
    const checks = [['CI', standing('ci')], ['Access', standing('access')]] as const
    if (!clear || checks.some(([, s]) => s === 'unknown') || c.problem || !c.tasks.length) return null
    const checked = ['Tasks', ...checks.filter(([, s]) => s === 'checked').map(([name]) => name)]
    return (
      <Box marginBottom={apart(c.surface)}>
        <Text color="success">✓ </Text>
        <Text dimColor>All clear</Text>
        <Text dimColor>{` · checked ${checked.join(', ')}`}</Text>
      </Box>
    )
  }
  const more = partway.length - SHOWN
  return (
    <Box flexDirection="column" marginBottom={apart(c.surface)}>
      {/* In line with the names below, which have an arrow before them. */}
      <Box paddingLeft={2}>
        <Text bold>Needs you</Text>
      </Box>
      <Box flexDirection="column" paddingLeft={2}>
        {/* A blank line between them, so each reads as one with its fix. */}
        {needs.map((n, i) => (
          <Box key={`needs-${n.key}`} marginTop={i ? 1 : 0} alignItems="flex-start">
            <Box width={2} flexShrink={0}>
              <Text color={n.color}>●</Text>
            </Box>
            <Box key={`needs-lines-${n.key}`} flexDirection="column" flexShrink={1}>
              <Box flexWrap="wrap" alignItems="flex-start" columnGap={3}>
                {/* As in Tasks: an ID is grey, and who stopped is yellow. */}
                <Box alignItems="flex-start">
                  {n.id ? <Box flexShrink={0}><Text dimColor>{`${n.id} `}</Text></Box> : null}
                  <Text>{n.text}</Text>
                </Box>
                {/* Who stopped and what to do about it go to the next line together. */}
                {n.by ? (
                  <Box key={`needs-by-${n.key}`} flexWrap="wrap" columnGap={3}>
                    <Text color={YELLOW}>{n.by}</Text>
                    {n.task ? <Box flexShrink={0}>{takeUp(c, n.task, `needs-take-${n.task.id}`, 'pick up')}</Box> : null}
                  </Box>
                ) : null}
              </Box>
              {n.detail ? <Text dimColor>{n.detail}</Text> : null}
              {n.why ? reasons(c, n.why) : null}
              {n.how ? <Text dimColor>{`Fix: ${n.how}`}</Text> : null}
              {n.fix
                ? link(
                    c,
                    `needs-fix-${n.key}`,
                    press => n.fix!.press(press.surface),
                    <Text color={n.copied ? 'success' : PRESS} {...lineUnder(c.surface)}>
                      {n.copied ? '✓ copied' : `${n.fix.label} ›`}
                    </Text>,
                  )
                : null}
            </Box>
          </Box>
        ))}
        {done ? <Box marginTop={1}>{done}</Box> : null}
        {more > 0 ? (
          <Box marginTop={1}>
            <Text dimColor>{`… ${more} more unfinished`}</Text>
          </Box>
        ) : null}
      </Box>
    </Box>
  )
}

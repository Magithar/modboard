import type { Block, Ctx } from './types'
import { LABEL, commandRow, outcome, standing } from './command'
import { GROUPS } from './tasks'
import { YELLOW } from './board'
import { CI_FAILED } from './attention'

// Your command blocks (tests, CI, anything with an output) under one heading,
// like Limits and Clock: each keeps its last good result when its command
// fails, and says how old it is. Folded, one line with their names; one that
// is not updating is named in yellow. With none set yet, it says where to add one.
// States that need a person: a tool to install, a sign-in, a network, or a
// repo whose own git config could run code.
export const WARN = new Set(['missing', 'auth', 'offline', 'unsafe', 'timeout'])

// The rows modBOARD makes, by name; one of any other name keeps its own.
const NAMES: Record<string, string> = { branch: 'Branch', changes: 'Changes', ci: 'CI', prs: 'PRs', tests: 'Tests' }
// In the folded line, a word among others.
const inline = (id: string) => (id === 'ci' || id === 'prs' ? NAMES[id]! : id)

type Piece = { text: string; color?: string }
const CI_WORDS: Record<string, string> = { success: 'passed', failure: 'failed', startup_failure: 'failed to start' }

// What a row says, in pieces, and the same in a few words for the folded line.
// The colour is the result's alone, read from where the block puts it and
// never from a name: a branch called fix-failing-login has failed at nothing.
export function reading(id: string, text: string): { row: Piece[]; brief: Piece[] } {
  const parts = text.split(' · ')
  if (id === 'branch') return { row: [{ text }], brief: [{ text: `on ${text}` }] }
  if (id === 'changes') {
    const n = [...text.matchAll(/(\d+) (?:modified|untracked)/g)].reduce((sum, m) => sum + Number(m[1]), 0)
    return { row: [{ text }], brief: [{ text: n ? `${n} change${n === 1 ? '' : 's'}` : 'no changes' }] }
  }
  if (id === 'ci') {
    // "success · Deploy · 2 d ago": the result, the workflow, when.
    const [result = '', ...rest] = parts
    const word = CI_WORDS[result] ?? result.replace(/_/g, ' ')
    const color = CI_FAILED.test(result) ? 'error' : result === 'success' ? 'success' : undefined
    const more = rest.length > 1 && rest[0]!.toLowerCase() === 'ci' ? rest.slice(1) : rest
    return { row: [{ text: word, color }, ...more.map(t => ({ text: t }))], brief: [{ text: `CI ${word}`, color }] }
  }
  if (id === 'prs') {
    // "2 open · 1 to review · #12 changes requested"
    const row = parts.map(t => ({ text: t, color: /^#\d+ changes requested$/.test(t) ? 'error' : /^#\d+ approved$/.test(t) ? 'success' : /^\d+ to review$/.test(t) ? YELLOW : undefined }))
    const news = row.filter(p => p.color).map(p => ({ ...p, text: p.text.replace(/^(\d+) to review$/, (_, n) => `${n} PR${n === '1' ? '' : 's'} to review`) }))
    const open = Number(/^(\d+) open/.exec(text)?.[1] ?? 0)
    return { row, brief: news.length ? news : [{ text: open ? `${open} PR${open === 1 ? '' : 's'} open` : 'no PRs open' }] }
  }
  if (id === 'tests') {
    // "npm test passed · 3 h ago · T-004": the result first, then what ran.
    const m = /^(.+) (passed(?: \(reported\))?) · (.+)$/.exec(text)
    if (m) return { row: [{ text: m[2]!, color: 'success' }, { text: m[1]! }, { text: m[3]! }], brief: [{ text: 'tests passed', color: 'success' }] }
  }
  return { row: [{ text, color: outcome(text) }], brief: [{ text: id, color: outcome(text) }] }
}

// A ready-made block as a row, like a command block's: its name, then its
// line. Yellow when it needs you, red when it broke, grey when there's nothing.
function readyRow(c: Ctx, id: string) {
  const { Box, Text } = c.ui
  const v = c.readyValues[id]
  const row: Piece[] =
    v?.state === 'ok' ? reading(id, v.text).row : [{ text: v ? v.text : 'waiting for its first run', color: !v ? undefined : WARN.has(v.state) ? YELLOW : v.state === 'error' ? 'error' : undefined }]
  const piece = (p: Piece) => (
    <Text color={p.color} dimColor={!p.color}>
      {p.text}
    </Text>
  )
  return (
    <Box key={`ready-${id}`}>
      <Box width={LABEL} flexShrink={0}>
        <Text dimColor>{NAMES[id] ?? id}</Text>
      </Box>
      <Box flexShrink={1}>
        {/* Grey unless its colour says something: nothing here is pressed, and white marks what is. */}
        {row.length === 1 ? piece(row[0]!) : <Text>{row.flatMap((p, i) => (i ? [<Text dimColor> · </Text>, piece(p)] : [piece(p)]))}</Text>}
      </Box>
    </Box>
  )
}

// Outside a git repo these four have the one thing to say, so it's said once.
const OF_GIT = new Set(['branch', 'changes', 'ci', 'prs'])
const NO_REPO = 'not a git repo'
const noRepo = (c: Ctx, ready: { id: string }[]) => ready.some(b => c.readyValues[b.id]?.state === 'empty' && c.readyValues[b.id]?.text === NO_REPO)

// One on only by default shows once it has something to say
// (lib/ready-blocks.mjs worthShowing): a clean tree is nothing to say.
const shown = (c: Ctx) => {
  const says = (id: string) => c.readyValues[id]?.state === 'ok' && !(id === 'changes' && c.readyValues[id]?.text === 'clean')
  return c.ready.filter(b => b.id !== 'access' && (!b.quiet || says(b.id)))
}
// A line while it holds only what is on by default; open once you have
// chosen a block for it, or added your own.
const projectOpen = (c: Ctx) => c.groupsOpen.checks ?? (c.commands.length > 0 || shown(c).some(b => !b.quiet))

export const checks: Block = {
  name: 'project',
  about: 'where the project stands',
  open: projectOpen,
  pane: c => {
    const { Box, Button, Text } = c.ui
    // Nothing ticked under it: no Project heading at all. The Blocks tab
    // lists what can go here.
    // Access is a block of its own (access.tsx).
    const all = shown(c)
    if (!c.commands.length && !all.length) return null
    const outside = noRepo(c, all)
    const ready = outside ? all.filter(b => !OF_GIT.has(b.id)) : all
    const open = projectOpen(c)
    const rows = c.commands.map(name => ({ name, s: standing(c, name) }))
    // Folded, how each stands, or its name; one that needs you (not updating,
    // a tool missing, not signed in) in yellow.
    const brief = [
      ...rows.map(({ name, s }) => ({ text: s?.stale ? `${name} not updating` : name, color: s?.stale ? YELLOW : s ? outcome(s.text) : undefined })),
      // One with no answer yet (no checks recorded) is left out: its name alone says nothing.
      ...ready.flatMap(b => {
        const v = c.readyValues[b.id]
        if (v?.state === 'ok') return reading(b.id, v.text).brief
        if (!v || v.state === 'empty') return []
        return [WARN.has(v.state) ? { text: `${inline(b.id)} ${v.text}`, color: YELLOW } : { text: `${inline(b.id)} not working`, color: 'error' }]
      }),
      ...(outside ? [{ text: NO_REPO }] : []),
    ].flatMap(({ text, color }: Piece) => [
      <Text dimColor> · </Text>,
      <Text color={color} dimColor={!color}>
        {text}
      </Text>,
    ])
    return (
      <Box flexDirection="column">
        <Box>
          <Button key="group-checks" plain onPress={() => c.act.toggleGroup('checks', open)}>
            <Text bold>{`${open ? '▾' : '▸'} ${GROUPS.checks.title}`}</Text>
          </Button>
          {!open ? brief : null}
        </Box>
        {open ? (
          <Box flexDirection="column" paddingLeft={2}>
            {
              // Label and answer, one under the other, as in a table.
              [...c.commands.map(name => (
                <Box>
                  {commandRow(c, name) ?? (
                    <Box>
                      <Box width={LABEL} flexShrink={0}>
                        <Text dimColor>{name}</Text>
                      </Box>
                      <Text dimColor>waiting for its first run</Text>
                    </Box>
                  )}
                </Box>
              )),
              ...(outside ? [<Text dimColor>Not a git repo</Text>] : []),
              ...ready.map(b => <Box>{readyRow(c, b.id)}</Box>)]
            }
          </Box>
        ) : null}
      </Box>
    )
  },
}

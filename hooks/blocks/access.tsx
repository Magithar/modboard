import type { Access } from '../../types'
import type { Block, Ctx } from './types'
import { lineUnder, link, pressable } from './types'
import { WARN } from './checks'
import { GROUPS, groupOpen, type GroupName } from './tasks'
import { YELLOW } from './board'
import { LOGO, PRESS } from './colours'

// What agents may do without asking, from allowctl, as the Board's card says
// it: each problem in one sentence, worst first, then the agents with none.
// What is to fix has its reasons and its button in Needs you, at the top; only
// what can wait has its button here. Red is high risk, yellow is fix soon, a hollow dot is minor.
//
// It is the block of your own named `access` (board blocks add access), so it
// is on the list of blocks only once you have added it, and its tick is the
// one every app shares (see register.tsx).
const DOT = { high: { mark: '●', color: 'error' }, review: { mark: '●', color: YELLOW }, tidy: { mark: '○', color: undefined } }

// Who did the checking: a link, its name in the logo's green, as modBOARD's is.
// A brand, so no look changes it. The green is inside the link: the desktop
// draws a link in its own blue, over any colour around it.
const ALLOWCTL = 'https://github.com/Magithar/allowctl'
function checkedBy({ ui: { Box, Link, Text } }: Ctx, words: string) {
  return (
    <Box>
      <Text dimColor>{words}</Text>
      <Text>
        <Link href={ALLOWCTL}>
          <Text color={LOGO}>allowctl</Text>
        </Link>
      </Text>
    </Box>
  )
}

// The facts' label column: room for "Commands" and a space after it.
const FACT = 10

// The facts that explain a problem, by allowctl's id for it: a row opens to
// these alone. One not named here (gone-folders) has none, so it doesn't open.
const EXPLAINS: Record<string, string[]> = {
  anything: ['Commands', 'Files', 'Web', 'Tools'],
  'no-sandbox': ['Commands', 'Sandbox'],
  'no-prompts': ['Commands', 'Sandbox'],
  'any-command': ['Commands'],
  'risky-commands': ['Commands'],
  'reads-any': ['Files'],
  secrets: ['Files'],
  edits: ['Files'],
  tools: ['Tools'],
}

// A fix as something to press, where there is one: allowctl's own words,
// matched whole, so nothing else it prints is ever run. `said` is false where
// the button says all the fix does.
type Fix = { label: string; said: boolean; press: (surface: string) => Promise<void> } | null
export function fixOf(c: Ctx, key: string, { agent, id, fix, ask, tidy }: Access['problems'][number]): Fix {
  if (ask?.length) return { label: 'Ask me first', said: false, press: () => c.act.askFirst(agent, id, ask) }
  // Nothing to choose: the folders are gone. It has an undo.
  if (tidy) return { label: 'Clean up', said: false, press: () => c.act.tidy(agent, id) }
  // The desktop app can't open it from here, so there it says what it does.
  if (fix === 'type /permissions in Claude Code') return { label: c.surface === 'desktop' ? 'Copy /permissions' : 'Open /permissions', said: false, press: c.act.openPermissions }
  if (/ (in|from) Codex's config\.toml$/.test(fix))
    return { label: 'Open config.toml', said: !/^remove (it|them) from /.test(fix), press: surface => c.act.openCodexConfig(key, surface) }
  return null
}

// What a press just fixed, with its undo, in place of what it fixed.
export function doneLine(c: Ctx, key: string, words: string, undo: () => Promise<void>) {
  const { Box, Text } = c.ui
  return (
    <Box key={`${key}-done`} flexWrap="wrap" alignItems="flex-start" columnGap={3}>
      <Box alignItems="flex-start">
        <Box width={2} flexShrink={0}>
          <Text color="success">✓</Text>
        </Box>
        <Text dimColor>{words}</Text>
      </Box>
      {link(c, `${key}-undo`, undo, <Text color={PRESS} {...lineUnder(c.surface)}>undo</Text>)}
    </Box>
  )
}

// Needs you, at the top, already shows what is to fix with its button, so
// this starts as one line. With only minor issues, it is open: nothing else shows that.
const accessOpen = (c: Ctx, problems: Access['problems']) => c.groupsOpen.access ?? !problems.some(p => p.level !== 'tidy')

// "A", "A and B", "A, B and C".
const listed = (names: string[], last = 'and') => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${last} ${names.at(-1)}` : names[0] ?? '')

function card(c: Ctx, { problems, agents, unchecked }: Access) {
  const { Box, Button, Text } = c.ui
  const tidied = c.tidied
    ? doneLine(c, 'access', `Removed ${c.tidied.count} old folder${c.tidied.count === 1 ? '' : 's'} from Codex`, () => c.act.undoTidy())
    : null
  // All clear is one line: nothing to fold, nothing to press.
  if (!problems.length) {
    const clear = (
      <Box paddingLeft={2}>
        <Text bold>{GROUPS.access.title}</Text>
        <Text dimColor> · </Text>
        {agents.length ? <Text color="success">✓ </Text> : null}
        <Text dimColor>{agents.length ? 'nothing to fix' : 'no agents here it can check'}</Text>
        {checkedBy(c, ' · checked by ')}
      </Box>
    )
    if (!tidied) return clear
    return (
      <Box flexDirection="column">
        {clear}
        <Box paddingLeft={2}>
          {tidied}
        </Box>
      </Box>
    )
  }
  const open = accessOpen(c, problems)
  const fine = agents.map(a => a.name).filter(n => !problems.some(p => p.agent === n))
  const row = (key: string, mark: string, color: string | undefined, lines: any) => (
    // From the top: the desktop centres a row, and the dot goes with the first line.
    <Box key={`row-${key}`} alignItems="flex-start">
      <Box width={2} flexShrink={0}>
        <Text color={color} dimColor={!color}>
          {mark}
        </Text>
      </Box>
      <Box flexDirection="column" flexShrink={1}>
        {lines}
      </Box>
    </Box>
  )
  const rows = problems.map(p => {
    const key = `access:${p.agent} ${p.id}`
    const facts = (agents.find(a => a.name === p.agent)?.facts ?? []).filter(f => EXPLAINS[p.id]?.includes(f.label))
    const unfolded = facts.length > 0 && groupOpen(c.groupsOpen, key as GroupName)
    const minor = p.level === 'tidy'
    // Needs you has the reasons and the button of what is to fix.
    const fix = minor ? fixOf(c, key, p) : null
    const copied = c.copied === key
    return row(key, DOT[p.level].mark, DOT[p.level].color, [
      facts.length ? (
        pressable(c, key, () => c.act.toggleGroup(key), <Text bold>{`${unfolded ? '▾' : '▸'} ${p.text}`}</Text>)
      ) : (
        // Not pressable: grey where it can wait, as its dot is.
        <Text dimColor={minor}>{p.text}</Text>
      ),
      minor && p.detail ? <Text dimColor>{p.detail}</Text> : null,
      minor && p.fix && (!fix || fix.said) ? <Text dimColor>{`Fix: ${p.fix}`}</Text> : null,
      // Blue is what to press to fix it, in every look.
      fix
        ? link(
            c,
            `fix-${key}`,
            press => fix.press(press.surface),
            <Text color={copied ? 'success' : PRESS} {...lineUnder(c.surface)}>
              {copied ? '✓ copied' : `${fix.label} ›`}
            </Text>,
          )
        : null,
      unfolded ? (
        <Box flexDirection="column" paddingLeft={2}>
          {facts.map(f => (
            <Box alignItems="flex-start">
              <Box width={FACT} flexShrink={0}>
                <Text dimColor>{f.label}</Text>
              </Box>
              <Box flexShrink={1}>
                <Text dimColor>{f.text}</Text>
              </Box>
            </Box>
          ))}
        </Box>
      ) : null,
    ])
  })
  if (tidied) rows.push(tidied)
  // Good news is one quiet line. Not "fine": allowctl found nothing, which isn't a promise.
  if (fine.length) rows.push(row('access:fine', '✓', 'success', <Text dimColor>{`Nothing to fix in ${listed(fine)}`}</Text>))
  // Then who checked, and which agents here it can't read.
  rows.push(
    <Box flexDirection="column">
      {checkedBy(c, 'Checked by ')}
      {unchecked.length ? <Text dimColor>{`It can't check ${listed(unchecked, 'or')}`}</Text> : null}
    </Box>,
  )
  const count = problems.filter(p => p.level !== 'tidy').length
  const minors = problems.length - count
  return (
    <Box flexDirection="column">
      <Box>
        <Button key="group-access" plain onPress={() => c.act.toggleGroup('access', open)}>
          <Text bold>{`${open ? '▾' : '▸'} ${GROUPS.access.title}`}</Text>
        </Button>
        {/* Grey: Needs you, above, has the colour. What only shows here is counted too. */}
        <Text dimColor>{count ? ` · ${count} to fix above${minors ? ` · ${minors} minor` : ''}` : ` · ${minors} minor issue${minors === 1 ? '' : 's'}`}</Text>
      </Box>
      {open ? (
        <Box flexDirection="column" paddingLeft={2}>
          {rows.map((r, i) => (
            <Box marginTop={i ? 1 : 0}>{r}</Box>
          ))}
        </Box>
      ) : null}
    </Box>
  )
}

export const access: Block = {
  name: 'access',
  about: 'what your agents may do without asking',
  open: c => {
    const card = c.readyValues.access?.access
    // Nothing to fix is one line, but for what was just tidied; no card is two.
    return !card || (card.problems.length ? accessOpen(c, card.problems) : !!c.tidied)
  },
  pane: c => {
    if (!c.ready.some(b => b.id === 'access')) return null
    const v = c.readyValues.access
    if (v?.access) return card(c, v.access)
    // No card: not run yet, allowctl missing or too old, or a command of
    // yours that prints only a line.
    const { Box, Text } = c.ui
    const color = !v ? undefined : WARN.has(v.state) ? YELLOW : v.state === 'error' ? 'error' : undefined
    return (
      <Box flexDirection="column">
        <Box paddingLeft={2}>
          <Text bold>{GROUPS.access.title}</Text>
        </Box>
        <Box paddingLeft={2}>
          <Text color={color} dimColor={!color}>
            {v ? v.text : 'waiting for its first run'}
          </Text>
        </Box>
      </Box>
    )
  },
}

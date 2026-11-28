import type { TaskFile } from '../../types'
import type { Block, Ctx } from './types'
import { label } from './tasks'

type Item = TaskFile['items'][number]

// What is left to do: every item not checked off. Plain bullets count too.
export const openItems = (items: Item[]) => items.filter(i => i.done !== true)

const NONE = 99
const rank = (i: Item) => i.priority ?? NONE

// Most urgent first; within a priority, the file's own order (sort is stable).
const byPriority = (items: Item[]) => [...items].sort((a, b) => rank(a) - rank(b))

// Within a priority, shortest tag first and the longest last (bug, docs,
// chore, feature), the same tags together, and items with no tag after
// them; otherwise the file's own order (sort is stable).
const tagRank = (i: Item) => (i.kind ? i.kind.length : Infinity)
export const byTag = (items: Item[]) =>
  [...items].sort((a, b) => rank(a) - rank(b) || tagRank(a) - tagRank(b) || (a.kind ?? '').localeCompare(b.kind ?? ''))

// The priorities the open items have, most urgent first.
export const tiers = (items: Item[]) => [...new Set(items.map(i => i.priority).filter((p): p is number => p !== null))].sort((a, b) => a - b)

// The tier the list is turned to: the one chosen, while the file still has it;
// else the most urgent there is. "all" stays "all".
export function currentTier(items: Item[], chosen: string): number | 'all' {
  if (chosen === 'all') return 'all'
  const have = tiers(items)
  return chosen !== '' && have.includes(Number(chosen)) ? Number(chosen) : (have[0] ?? 'all')
}

// The tier after the current one: each priority the file has, then "all",
// then round to the most urgent again.
export function nextTier(items: Item[], chosen: string): string {
  const cycle: (number | 'all')[] = [...tiers(items), 'all']
  return String(cycle[(cycle.indexOf(currentTier(items, chosen)) + 1) % cycle.length])
}

// The items the list shows at a tier: that priority's, or every one for
// "all", in the list's order. A file without priorities, all in its order.
export function tierItems(items: Item[], chosenTier: string): Item[] {
  if (!tiers(items).length) return items
  const tier = currentTier(items, chosenTier)
  return byTag(tier === 'all' ? items : items.filter(i => i.priority === tier))
}

// The tags among some items, in the list's order: shortest first, then a to z.
export const kindsIn = (items: Item[]) =>
  [...new Set(items.map(i => i.kind).filter((k): k is string => !!k))].sort((a, b) => a.length - b.length || a.localeCompare(b))

// The tag the list is filtered to: the one chosen, while the items still
// have it; else none ('' is every tag).
export const currentKind = (items: Item[], chosen: string) => (kindsIn(items).includes(chosen) ? chosen : '')

// The tag after the current one, like the priority button: each tag the
// items have, then every tag, and round again.
export function nextKind(items: Item[], chosen: string): string {
  const cycle = ['', ...kindsIn(items)]
  return cycle[(cycle.indexOf(currentKind(items, chosen)) + 1) % cycle.length]!
}

// The item's kind (#bug in task.md) in its own column before the text, as
// the Tasks block has it after the ID, so the kinds line up: coloured as
// there (bug red, feature blue, review violet, any other grey). `kindW` is
// the column's width, 0 when no shown item has a kind: then no column.
export const kindWidth = (items: Item[]) => {
  const longest = Math.max(0, ...items.map(i => i.kind?.length ?? 0))
  return longest ? longest + 2 : 0
}

function Kind(c: Ctx, i: Item, kindW: number) {
  const { Box, Text } = c.ui
  if (!kindW) return null
  const k = i.kind ? label(`kind=${i.kind}`) : undefined
  return (
    <Box width={kindW} flexShrink={0}>
      {k ? <Text color={k.color} dimColor={!k.color}>{k.text}</Text> : null}
    </Box>
  )
}

// The priority column of the "all" view: on every row, so each line reads as
// a task of its own, never as the second line of the one above. Items with
// none have a dash.
function Ranked(c: Ctx, i: Item, kindW: number) {
  const { Box, Text } = c.ui
  return (
    <Box>
      <Box width={4} flexShrink={0}>
        <Text dimColor>{i.priority === null ? '–' : `P${i.priority}`}</Text>
      </Box>
      {Kind(c, i, kindW)}
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate">{i.text}</Text>
      </Box>
    </Box>
  )
}

// One item, a grey dot before it, as a handoff's points have.
function Row(c: Ctx, i: Item, indent: number, kindW: number) {
  const { Box, Text } = c.ui
  return (
    <Box paddingLeft={indent + i.depth * 2}>
      <Text dimColor>· </Text>
      {Kind(c, i, kindW)}
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate">{i.text}</Text>
      </Box>
    </Box>
  )
}

// The project's own task file, beside the board, reduced to what is left to
// do. Closed, one line: the file and how much is open, and, when the file has
// priorities, a second button that turns through them like the effort block:
// "P0", "P1", …, "all", and round again: the rows say how many. Pressing it shows that tier.
// Open, a single tier is just its work; "all" is every priority in order,
// each row with its own; a file without priorities keeps its own order
// under its headings. Open, it shows every open item, read again from the
// file on each press. It is for
// reading: to work an item through the board, add it there (board add).
export const taskfile: Block = {
  name: 'todo',
  about: 'your task.md',
  pane: c => {
    const { Box, Button, Text } = c.ui
    const { file } = c.taskfile
    if (!file) return null
    const left = openItems(c.taskfile.items)
    const ranked = tiers(left).length > 0
    const tier = currentTier(left, c.taskfileTier)
    // Open, a second button beside the priority's turns through the tags
    // this priority has (see nextKind); it shows the one picked, in its colour.
    const atTier = tierItems(left, c.taskfileTier)
    const kinds = kindsIn(atTier)
    const kind = currentKind(atTier, c.taskfileKind)
    const shown = kind ? atTier.filter(i => i.kind === kind) : atTier
    const picked = kind ? label(`kind=${kind}`) : undefined
    const count = !left.length ? 'all done' : kind ? `${shown.length} of ${left.length} open` : `${left.length} open`
    const head = (
      <Box gap={3}>
        {/* Only the name is the button; the count beside it is grey text, so
            the hover highlight covers what you click and nothing else. */}
        <Box>
          <Button key="taskfile" plain onPress={c.act.toggleTaskfile}>
            <Text bold>{`${c.taskfileOpen ? '▾' : '▸'} To do`}</Text>
          </Button>
          <Text dimColor>{` · ${c.taskfileOpen ? count : left.length ? `${left.length} open` : 'all done'}`}</Text>
        </Box>
        {ranked && (
          // Bold, like compact: it reads as a button, not a label.
          <Button key="tier" plain onPress={c.act.nextTier}>
            <Text bold>{tier === 'all' ? 'all' : `P${tier}`}</Text>
          </Button>
        )}
        {c.taskfileOpen && kinds.length > 0 && (
          <Button key="kind" plain onPress={c.act.nextKind}>
            <Text bold color={picked?.color}>{picked ? picked.text : 'all tags'}</Text>
          </Button>
        )}
      </Box>
    )
    if (!c.taskfileOpen || !left.length) return head

    // Open, every item shows; the pane scrolls.
    const kindW = kindWidth(shown)
    let body
    if (ranked && tier === 'all') body = shown.map(i => Ranked(c, i, kindW))
    // One tier: each row still says its priority (P0) where the dot was, as
    // the "all" view's rows do.
    else if (ranked) body = shown.map(i => Ranked(c, i, kindW))
    else
      body = [...new Set(shown.map(i => i.section))].map(s => (
        <Box flexDirection="column" marginTop={1}>
          {s && <Text dimColor>{s}</Text>}
          {shown.filter(i => i.section === s).map(i => Row(c, i, 2, kindW))}
        </Box>
      ))
    return (
      <Box flexDirection="column">
        {head}
        {ranked ? (
          <Box flexDirection="column" marginTop={1}>
            {body}
          </Box>
        ) : (
          body
        )}
        {/* The heading says what it is; open, this says where it came from,
            under the list, as the board page has it. */}
        <Box marginTop={1}>
          <Text dimColor>{`from ${file}`}</Text>
        </Box>
      </Box>
    )
  },
}

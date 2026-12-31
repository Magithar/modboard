import type { Task, TaskFile } from '../../types'
import type { Block, Ctx } from './types'
import { link } from './types'
import { label } from './tasks'
import { PRESS } from './colours'

type Item = TaskFile['items'][number]

// What is left to do: every item not checked off. Plain bullets count too.
export const openItems = (items: Item[]) => items.filter(i => i.done !== true)

const NONE = 99
const rank = (i: Item) => i.priority ?? NONE

// Most urgent first; within a priority, the file's own order (sort is stable).
const byPriority = (items: Item[]) => [...items].sort((a, b) => rank(a) - rank(b))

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
  return byPriority(tier === 'all' ? items : items.filter(i => i.priority === tier))
}

// The tags among some items, a to z, as on the page.
export const kindsIn = (items: Item[]) => [...new Set(items.map(i => i.kind).filter((k): k is string => !!k))].sort((a, b) => a.localeCompare(b))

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
// there (bug red, feature pink, review violet, any other grey). `kindW` is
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

// What starts an item: the words for Claude go in the prompt box, and the
// person sends them. The file is only read, so the work goes on the board.
const plain = (text: string) => text.replace(/\s+/g, ' ').trim()
function Start(c: Ctx, i: Item) {
  const { Box, Text } = c.ui
  const key = `todo-start-${c.taskfile.items.indexOf(i)}`
  return (
    <Box key={`${key}-box`} marginLeft={2} flexShrink={0}>
      {link(c, key, () => c.act.askClaude(`Add to the board and start: ${plain(i.text).slice(0, 200)} (from ${c.taskfile.file})`), <Text color={PRESS}>start</Text>)}
    </Box>
  )
}

// The open items not on the board yet, how many are on it, under the same
// words, and how many of those are done. As the page has it (lib/block-data.mjs
// onBoard), from the tasks as they are now. One the board has is in Tasks.
const key = (text: string) => plain(text).slice(0, 500).trim().toLowerCase()
export function splitItems(items: Item[], tasks: Task[]) {
  const open = openItems(items)
  const live = new Set(tasks.filter(t => t.status !== 'done').map(t => key(t.title)))
  const done = new Set(tasks.filter(t => t.status === 'done').map(t => key(t.title)).filter(k => !live.has(k)))
  const taken = open.filter(i => live.has(key(i.text)) || done.has(key(i.text)))
  return { left: open.filter(i => !taken.includes(i)), taken: taken.length, done: taken.filter(i => done.has(key(i.text))).length }
}

// With this few items there is nothing to filter, as on the page: all of them
// show, whatever was picked when there were more.
export const SHORT = 6

// One item. `mark`: its priority, under "all", so each row says its own (a
// dash for none); under one priority nothing, since the button says it; a
// grey dot in a file without priorities, as a handoff's points have.
function Row(c: Ctx, i: Item, mark: 'priority' | 'dot' | null, kindW: number) {
  const { Box, Text } = c.ui
  return (
    <Box paddingLeft={mark === 'dot' ? 2 + i.depth * 2 : 0}>
      {mark === 'priority' ? (
        <Box width={4} flexShrink={0}>
          <Text dimColor>{i.priority === null ? '–' : `P${i.priority}`}</Text>
        </Box>
      ) : null}
      {mark === 'dot' ? <Text dimColor>· </Text> : null}
      {Kind(c, i, kindW)}
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate">{i.text}</Text>
      </Box>
      {Start(c, i)}
    </Box>
  )
}

// The project's own task file, beside the board, reduced to what is left to
// do. Closed, one line: the file, how much is open, and how much of it is the
// most urgent. Open, a short list shows whole; a longer one starts on the most urgent
// priority, and beside the heading,
// one button turns through the priorities and "all", like the effort block, and
// another through the tags there. The rows
// keep the file's own order; a file without priorities keeps its headings too.
// It is read again on each press of its name. The file is never written:
// `start` hands an item to Claude, to put on the board.
export const taskfile: Block = {
  name: 'todo',
  label: 'From task.md',
  about: "what's left in your task file",
  open: c => c.taskfileOpen && openItems(c.taskfile.items).length > 0,
  pane: c => {
    const { Box, Button, Text } = c.ui
    const { file } = c.taskfile
    if (!file) return null
    const { left, taken, done } = splitItems(c.taskfile.items, c.tasks)
    const filters = left.length > SHORT
    const have = tiers(left)
    const tier = filters ? currentTier(left, c.taskfileTier) : 'all'
    const atTier = tierItems(left, String(tier))
    const kinds = kindsIn(atTier)
    const kind = filters ? currentKind(atTier, c.taskfileKind) : ''
    const shown = kind ? atTier.filter(i => i.kind === kind) : atTier
    const picked = kind ? label(`kind=${kind}`) : undefined
    const at = (p: number) => left.filter(i => i.priority === p).length
    // Folded, how much of it is the most urgent, where that isn't all of it.
    const urgent = have.length && at(have[0]!) < left.length ? ` · ${at(have[0]!)} P${have[0]}` : ''
    const count = !left.length ? (taken ? 'all on the board' : 'all done') : !c.taskfileOpen ? `${left.length} open${urgent}` : shown.length < left.length ? `${shown.length} of ${left.length} open` : `${left.length} open`
    const head = (
      <Box gap={3}>
        {/* Only the name is the button; the count beside it is grey text, so
            the hover highlight covers what you click and nothing else. */}
        <Box>
          <Button key="taskfile" plain onPress={c.act.toggleTaskfile}>
            <Text bold>{`${c.taskfileOpen ? '▾' : '▸'} From ${file}`}</Text>
          </Button>
          <Text dimColor>{` · ${count}`}</Text>
        </Box>
        {c.taskfileOpen && filters && have.length > 0 && (
          <Button key="tier" plain onPress={c.act.nextTier}>
            <Text bold>{tier === 'all' ? 'all' : `P${tier}`}</Text>
          </Button>
        )}
        {c.taskfileOpen && filters && kinds.length > 0 && (
          <Button key="kind" plain onPress={c.act.nextKind}>
            <Text bold color={picked?.color}>{picked ? picked.text : 'all tags'}</Text>
          </Button>
        )}
      </Box>
    )
    if (!c.taskfileOpen || (!left.length && !taken)) return head

    // Open, every item shows; the pane scrolls.
    const kindW = kindWidth(shown)
    return (
      <Box flexDirection="column">
        {head}
        <Box flexDirection="column" paddingLeft={2}>
            {have.length
              ? shown.map(i => Row(c, i, tier === 'all' ? 'priority' : null, kindW))
              : [...new Set(shown.map(i => i.section))].map((s, n) => (
                  <Box flexDirection="column" marginTop={n ? 1 : 0}>
                    {s && <Text dimColor>{s}</Text>}
                    {shown.filter(i => i.section === s).map(i => Row(c, i, 'dot', kindW))}
                  </Box>
                ))}
            {/* Where the rest went, as on the page: they are worked on in Tasks. */}
            {taken ? <Text dimColor>{`${taken} on the board${done ? ` · ${done} done` : ''}`}</Text> : null}
        </Box>
      </Box>
    )
  },
}

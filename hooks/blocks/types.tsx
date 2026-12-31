// Blank rows between the pane's sections: one blank line, with no rule. The
// desktop draws a blank row as half a line, so two make one there.
export const apart = (surface: string) => (surface === 'desktop' ? 2 : 1)

import type { Agent, AskAbout, ReadyBlock, ReadyValue, Reminder, SharedTimer, Task, TaskFile, Usage, Weather } from '../../types'

// What every block draws from. `ui` is the surface's own element table.
export type Ctx = {
  // Svg is there on every surface but the terminal.
  ui: { Box: any; Text: any; Button: any; Link: any; Svg?: any }
  // Yellow in the person's colours, as an image needs it: an exact colour.
  alertInk: string
  // Where it is drawn: 'terminal', 'desktop'.
  surface: string
  width: number
  now: number
  who: string
  tasks: Task[]
  agents: Agent[]
  usage: Usage
  model: string
  effort: string
  // The last good line each command block printed, by block name: kept when
  // its command fails, so the result doesn't go blank. `commands` names the
  // command blocks in the order the setting gives them; `commandState` says
  // when each last succeeded and since when it has failed (ms, or null); a
  // result older than `staleMs` says its age, and one whose command has failed
  // that long says it is not updating.
  custom: Record<string, string>
  commands: string[]
  commandState: Record<string, CommandState>
  staleMs: number
  // The project's task.md, and whether its list is open in the pane.
  taskfile: TaskFile
  taskfileOpen: boolean
  // The priority the task file's list is turned to: "0" for P0, "all", or ""
  // for the most urgent there is (see taskfile.tsx).
  taskfileTier: string
  // The tag To do is filtered to, '' for every tag.
  taskfileKind: string
  // Which task groups the person opened or closed, by name (see tasks.tsx).
  groupsOpen: Record<string, boolean>
  doneShown: number // how many finished tasks Done lists
  // The person's home directory, so a path reads ~/code/app; and the task whose
  // worktree path was just copied, for a moment, so its row says so.
  home: string
  copied: string
  // The last weather reading, or null before one (or with no location set);
  // the alarm times set, "07:30"; and the one ringing now, or ''.
  weather: Weather | null
  alarms: string[]
  ringing: string
  // One-off alarms an agent set, each with its note.
  reminders: Reminder[]
  // The shared timer, or null; and the length the Timer's button is on.
  timer: SharedTimer | null
  // Whether the Timer draws inside Clock: when both are ticked.
  timerInClock: boolean
  // Whether the weather has a place; without one the clock says how to give it.
  located: boolean
  // The block just moved on the Order screen, lit for a moment.
  moved: string
  // Why the board couldn't be read just now, or '': what the pane shows is
  // then old. The work block says it under its title; the pane says it on
  // top when work isn't the first block.
  problem: string
  // The agent just set to ask first, for as long as undo is offered, or null.
  asked: Asked | null
  // The same for folders just cleaned up: how many, and its snapshot.
  tidied: Tidied | null
  // Ready-made blocks that are on, in the registry's order, and each one's
  // last line (see lib/ready-blocks.mjs).
  ready: ReadyBlock[]
  // Ones read only for Needs you, their own block off.
  watched: ReadyBlock[]
  readyValues: Record<string, ReadyValue>
  // What a pressed block can do: each switches the session the way the
  // matching slash command would.
  act: { nextModel: () => Promise<void>; nextEffort: () => Promise<void>; toggleTaskfile: () => Promise<void>; nextTier: () => Promise<void>; nextKind: () => Promise<void>; toggleGroup: (name: string, open?: boolean) => Promise<void>; toggleTask: (id: string) => Promise<void>; compact: () => Promise<void>; openBoard: () => Promise<void>; openPage: (surface: string) => Promise<void>; showDone: (count: number) => Promise<void>; openBlocks: () => Promise<void>; askClaude: (text: string) => Promise<void>; copyPath: (id: string, path: string, surface: string) => Promise<void>; copy: (key: string, text: string, surface: string, instead: string) => Promise<void>; openPermissions: (surface: string) => Promise<void>; openCodexConfig: (key: string, surface: string) => Promise<void>; askFirst: (agent: string, id: string, commands: AskAbout[]) => Promise<void>; undoAskFirst: () => Promise<void>; tidy: (agent: string, id: string) => Promise<void>; undoTidy: () => Promise<void>; stopAlarm: () => Promise<void>; setAlarm: () => Promise<void>; clearAlarm: (at: string) => Promise<void>; setCity: () => Promise<void>; startTimer: (min: number) => Promise<void>; askTimer: () => Promise<void>; stopTimer: () => Promise<void> }
}

// What `Ask me first` changed: the commands it asks about (none named when it
// was all of them), and allowctl's snapshot of the settings before it.
export type Asked = { agent: string; about: string; snapshot: string; at: number }

export type Tidied = { count: number; snapshot: string; at: number }

export type CommandState = { ok: number | null; failing: number | null }

// One way a block can draw in the band, and how many columns it takes.
// `end`: the part sits at the line's right end, by Claude Code's own control.
export type BandForm = { tree: any; width: number; end?: boolean }

// A block is one part of the board's display. It may draw in the band above
// the prompt, in the /board pane, or both, and returns null when it has
// nothing worth showing. In the band it offers its forms widest first; the
// band never wraps, so when the line is short it takes a narrower form, and
// past the narrowest it leaves the block out.
export type Block = {
  name: string
  // What it shows, in a few words, on the pane's list of blocks. Every block
  // with a pane part is on that list by itself; `listed: false` leaves it off.
  about?: string
  // Its name on the Blocks and Order tabs, when not its capitalised name:
  // `work` shows as Tasks, as the board page calls it.
  label?: string
  listed?: false
  band?: (c: Ctx) => BandForm[] | null
  pane?: (c: Ctx) => any
  // For one under a ▾ heading: whether it is open now. Folded ones sit together
  // as a list. One without it has no arrow, and is set in to line up with those.
  open?: (c: Ctx) => boolean
  // A bar block's figures for the Limits heading when it is folded:
  // "context 72%". Each comes with its percent, which colours it, and, when
  // it runs low, with when it is back (`after`), said while there's room.
  brief?: (c: Ctx) => { name: string; percent: number; after?: string }[]
}

// A run of text that never wraps, and its width.
export function words(Text: any, text: string, props: Record<string, unknown> = {}): BandForm {
  return { tree: <Text {...props} wrap="truncate">{text}</Text>, width: [...text].length }
}

// What a link shows under the pointer. The desktop app draws a pill behind
// whatever can be pressed, so a line under the words as well would be two marks
// for one thing; the other surfaces have the line.
export const lineUnder = (surface: string) => (surface === 'desktop' ? {} : { hover: { underline: true } })

// A line of text to press that starts in the same column as plain text. The
// desktop draws a plain Button as its own, set in from the left; around a Box
// it draws no button of its own. The terminal is the other way round: there a
// Button around a Box is what moves over, so it keeps the plain one.
export function pressable({ ui: { Box, Button }, surface }: Ctx, key: string, press: (e: { surface: string }) => unknown, text: any) {
  return (
    <Button key={key} plain onPress={press}>
      {surface === 'desktop' ? <Box>{text}</Box> : text}
    </Button>
  )
}

// A blue link: every one is this, so they all look alike under the pointer. The
// desktop's pill is cut to the button, its round ends into the words: there the
// button has a space at each side, taken back outside it, so the words stay
// where they were. Two side by side need 3 between them for the pills to part.
export function link(c: Pick<Ctx, 'ui' | 'surface'>, key: string, press: (e: { surface: string }) => unknown, text: any) {
  const { Box } = c.ui
  if (c.surface !== 'desktop') return pressable(c as Ctx, key, press, text)
  return <Box marginX={-1}>{pressable(c as Ctx, key, press, <Box paddingX={1}>{text}</Box>)}</Box>
}

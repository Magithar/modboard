import type { Note, Task } from '../../types'
import type { Block, Ctx } from './types'
import { Problem } from './problem'
import { branchOf, commitOf, goingQuiet, handedOffBy, handoffWaiting, lastCheck, tilde } from './attention'
import { YELLOW } from './board'

// Who a row is about. The group's heading says what they did ("In progress",
// "Unfinished"), so the row only names them. Warnings are what needs you:
// an agent gone quiet, or work left partway.
function status(t: Task, { now, who }: Ctx): { text: string; warn: boolean } {
  // A done task names who finished it: whoever wrote its verification note.
  if (t.status === 'done') {
    const by = t.notes.at(-1)?.by ?? ''
    return { text: by === who ? 'you' : by, warn: false }
  }
  if (t.claim) {
    const name = t.claim.owner === who ? 'you' : t.claim.owner
    if (goingQuiet(t, now)) return { text: `${name} · idle`, warn: true }
    return { text: name, warn: false }
  }
  if (handoffWaiting(t)) return { text: handedOffBy(t), warn: true }
  // Not ready yet: what it waits on. Nobody can take it until that is done.
  if (t.waitingOn?.length) return { text: `waits on ${t.waitingOn.join(', ')}`, warn: false }
  return { text: '', warn: false }
}

// A label as the pane shows it. A kind shows by its value alone, in its
// colour when it is one the board knows: a feature blue, a bug red, a review
// violet, the same as the board page's tag chips. Any other kind grey. Other labels keep
// key=value, in grey.
// The CLI and the tools keep the full label (kind=bug), since agents filter by it.
// A task's kind, the first kind= label, as the pane shows it; or none.
export const kindOf = (t: Task) => {
  const k = (t.labels ?? []).find(l => l.startsWith('kind=') && l.length > 5)
  return k ? label(k) : undefined
}

const KINDS: Record<string, string> = { feature: '#4F86B8', bug: '#D64545', review: '#8A7BC0' }

export function label(l: string): { text: string; color?: string } {
  const [key, value] = l.split('=')
  if (key !== 'kind' || !value) return { text: l }
  return { text: value, color: KINDS[value] }
}

// `kindW`: the width of the kind column after the ID, 0 when the group has no kinds.
function Row(c: Ctx, t: Task, kindW = 0) {
  const { Box, Button, Text } = c.ui
  const kind = kindW ? kindOf(t) : undefined
  // Handoff points and facts line up under the title's text, past its arrow
  // ("▾ "), as a group's rows sit under its heading's words.
  const under = 7 + kindW + 2
  const { text, warn } = status(t, c)
  // Work left partway shows its handoff under the title: what is done and what
  // is left, as the agent wrote it, one point a line where it used semicolons.
  const note = handoffWaiting(t) ? t.notes.at(-1)! : undefined
  const handoff = note ? note.text.replace(/^HANDOFF:\s*/, '') : ''
  const points = handoff.split(';').map(p => p.trim()).filter(Boolean)
  // A task with a handoff opens and closes by its title; open until closed.
  const open = !handoff || taskOpen(c.groupsOpen, t.id)
  const titleText = (
    // Bold white is for what you can click: a title with a handoff, as the
    // group headings are. A title you can't click is plain white. A title
    // that opens has the headings' arrow before it, bold white as they have,
    // to say it opens and whether it is open.
    <Text wrap="truncate">
      {handoff ? <Text bold>{`${open ? '▾' : '▸'} `}</Text> : null}
      {handoff ? <Text bold>{t.title}</Text> : t.title}
      {/* Other labels after the title, grey (see label below). */}
      {(t.labels ?? []).filter(l => !(kindW && kind && l.startsWith('kind='))).map(l => {
        const { text, color } = label(l)
        return (
          <Text color={color} dimColor={!color}>
            {`  ${text}`}
          </Text>
        )
      })}
    </Text>
  )
  // The group's heading already says the task's state; the row needs no mark.
  const row = (
    <Box>
      <Box width={7} flexShrink={0}>
        <Text dimColor>{t.id}</Text>
      </Box>
      {/* The kind, in its own column after the ID, so the kinds line up. */}
      {kindW ? (
        <Box width={kindW} flexShrink={0}>
          {kind ? <Text color={kind.color} dimColor={!kind.color}>{kind.text}</Text> : null}
        </Box>
      ) : null}
      <Box key={`title-${t.id}`} flexGrow={1} flexShrink={1}>
        {/* Bold is for what opens and closes: the group headings, and a
            title with a handoff. Other titles plain; yours says "you" at the right. */}
        {/* With a handoff, the title is the button that shows or hides it:
            bold, as the group headings that open and close are. No underline
            under the pointer: the bold already says it can be clicked. */}
        {handoff ? (
          <Button key={`task-${t.id}`} plain onPress={() => c.act.toggleTask(t.id)}>
            {titleText}
          </Button>
        ) : (
          titleText
        )}
      </Box>
      {text && (
        <Box marginLeft={2} flexShrink={0}>
          <Text color={warn ? YELLOW : undefined} dimColor={!warn}>
            {text}
          </Text>
        </Box>
      )}
    </Box>
  )
  if (!handoff || !open) return row
  return (
    <Box flexDirection="column">
      {row}
      {/* A blank line under the title, as between the facts below, so the
          task reads in three even parts: title, handoff, facts. */}
      <Box flexDirection="column" marginTop={1}>
        {points.map(p => (
          <Box paddingLeft={under}>
            <Text dimColor wrap="truncate">
              {points.length > 1 ? `· ${p}` : p}
            </Text>
          </Box>
        ))}
      </Box>
      {Facts(c, t, note!, under)}
    </Box>
  )
}

// A button's text wraps rather than cut, so the path is cut here, from the
// start, to what is left of the pane after the group, row and label indents
// and the pane's own margin.
const INDENT = 2 + 7 + 7 + 2
const cutStart = (text: string, room: number) => {
  const chars = [...text]
  return chars.length <= room ? text : `…${chars.slice(chars.length - Math.max(1, room - 1)).join('')}`
}

// The files the work changed, as many as fit, then how many more:
// "src/login.tsx, api/auth.ts +3".
function fileList(files: string[], room: number) {
  let shown = ''
  let n = 0
  for (const f of files) {
    const more = files.length - n - 1
    const next = shown ? `${shown}, ${f}` : f
    if ([...next].length + (more ? ` +${more}`.length : 0) > room && n > 0) break
    shown = next
    n++
  }
  return n < files.length ? `${shown} +${files.length - n}` : shown
}

// A fact under a handoff: a grey label, then its value in plain text, so the
// label recedes and the fact stands out; lined up as the Limits rows are.
const LABEL = 7
function Fact(c: Ctx, label: string, value: string) {
  const { Box, Text } = c.ui
  return (
    <Box>
      <Box width={LABEL} flexShrink={0}>
        <Text dimColor>{label}</Text>
      </Box>
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate">
          {value}
        </Text>
      </Box>
    </Box>
  )
}

// Under a handoff, apart from its points: where the work sits (the branch and
// commit, then the worktree's path, which copies as a cd), and the last check
// that passed. A check made before the handoff's commit, or before changes
// left uncommitted, says so. Nothing to say, nothing drawn.
function Facts(c: Ctx, t: Task, note: Note, under = 7) {
  const { Box, Button, Text } = c.ui
  const where = note.where
  const check = lastCheck(t)
  if (!where && !check) return null
  let passed = ''
  if (check) {
    const w = check.where
    const later = w && where && w.commit !== where.commit
    const since = w && where && !later && where.dirty && !w.dirty
    passed = `${check.check!.cmd} passed${w ? ` at ${w.commit || 'no commits'}` : ''}${later ? ' (before later changes)' : since ? ', before uncommitted changes' : w?.dirty && !where ? ', uncommitted changes' : ''}`
  }
  const copied = c.copied === t.id
  return (
    <Box flexDirection="column" marginTop={1} paddingLeft={under}>
      {where && Fact(c, 'where', branchOf(where))}
      {where && (
        <Box key={`path-${t.id}`} flexDirection="column" marginTop={1}>
          <Box>
            <Box width={LABEL} flexShrink={0}>
              <Text dimColor>path</Text>
            </Box>
            <Box flexGrow={1} flexShrink={1}>
              {/* The path is the button: a press copies a cd to it, and it says
                  ✓ copied for a moment. Cut from the start: the worktree's own
                  folder is what tells them apart. Underlined under the pointer. */}
              <Button key={`copy-${t.id}`} plain onPress={(press: { surface: string }) => c.act.copyPath(t.id, where.worktree, press.surface)}>
                <Text color={copied ? 'success' : undefined} wrap="truncate" hover={{ underline: true }}>
                  {copied ? '✓ copied' : cutStart(tilde(where.worktree, c.home), c.width - INDENT - (under - 7))}
                </Text>
              </Button>
            </Box>
          </Box>
        </Box>
      )}
      {where?.files?.length ? <Box marginTop={1}>{Fact(c, 'files', fileList(where.files, c.width - INDENT - (under - 7)))}</Box> : null}
      {/* A blank line between the rows, so each reads on its own. */}
      {check && <Box marginTop={where ? 1 : 0}>{Fact(c, 'check', passed)}</Box>}
    </Box>
  )
}

const DONE_SHOWN = 20

// The groups, each a heading that opens and closes like the task file's.
// What needs you starts open; what nobody has started, and what is done, start
// closed, one line with its count, so the pane fits on screen.
export const GROUPS = {
  // All the task groups at once, under one Tasks heading with the totals.
  tasks: { title: 'Tasks', open: true },
  'in-progress': { title: 'In progress', open: true },
  partway: { title: 'Unfinished', open: true },
  'not-started': { title: 'Not started', open: false },
  done: { title: 'Done', open: false },
  // Not a task group: the pane's bars (context, the 5-hour limit), folded the
  // same way. See register.tsx.
  limits: { title: 'Limits', open: true },
  // The pixel clock, with its weather and alarm (see pixel.tsx).
  clock: { title: 'Clock', open: true },
  // Where the project stands: ready-made blocks and your command blocks
  // (see checks.tsx). Its key is still `checks`, as kept in older sessions.
  checks: { title: 'Project', open: true },
} as const
export type GroupName = keyof typeof GROUPS

// Whether a task's handoff shows: as the person last left it, else open.
export const taskOpen = (chosen: Record<string, boolean>, id: string) => chosen[`task:${id}`] ?? true
// Whether a group is open: as the person last left it, else its default.
export const groupOpen = (chosen: Record<string, boolean>, name: GroupName) => chosen[name] ?? GROUPS[name].open

// A heading that is a button ("▾ In progress · 2"), then, open, all its rows.
function Group(c: Ctx, name: GroupName, list: Task[], last = false, kindW = 0) {
  const { Box, Button, Text } = c.ui
  if (!list.length) return null
  const open = groupOpen(c.groupsOpen, name)
  // Done only grows: the newest few, then how many more. The rest is drawn
  // nowhere, so a board with thousands done opens as fast as a new one.
  const shown = name === 'done' ? list.slice(0, DONE_SHOWN) : list
  const more = list.length - shown.length
  return (
    <Box flexDirection="column">
      {/* The name is the button, bold; the count is grey text beside it. */}
      <Box>
        <Button key={`group-${name}`} plain onPress={() => c.act.toggleGroup(name)}>
          <Text bold>{`${open ? '▾' : '▸'} ${GROUPS[name].title}`}</Text>
        </Button>
        <Text dimColor>{` · ${list.length}`}</Text>
      </Box>
      {open && (
        // A blank line under the heading and after the rows, so each group
        // reads as its own block; the last leaves that to what follows the pane.
        <Box flexDirection="column" paddingLeft={2} marginTop={1} marginBottom={last ? 0 : 1}>
          {/* Work left partway carries its handoff, so each task there sits apart. */}
          {shown.map((t, i) => (name === 'partway' && i > 0 ? <Box marginTop={1}>{Row(c, t, kindW)}</Box> : Row(c, t, kindW)))}
          {more > 0 ? <Text dimColor>{`… ${more} more: board list --all`}</Text> : null}
        </Box>
      )}
    </Box>
  )
}

// In progress first; then work someone stopped partway, which needs picking
// up; then what nobody has started; then what is done.
// What needs you is never cut short.
export const tasks: Block = {
  name: 'work',
  label: 'Tasks',
  about: "who's doing what",
  pane: c => {
    const { Box, Text } = c.ui
    const todo = c.tasks.filter(t => t.status === 'todo')
    const working = c.tasks.filter(t => t.status === 'claimed').length
    // Most recently finished first: what was just done is what you look for.
    const done = c.tasks.filter(t => t.status === 'done').sort((a, b) => (b.notes.at(-1)?.at ?? '').localeCompare(a.notes.at(-1)?.at ?? ''))
    // The pane's title: the logo and which session this is.
    const title = (
      <Box marginBottom={1}>
        {/* The logo's green, bold: the pane's name, a heading where the
            surface has sizes (the terminal has one). */}
        <Text bold color="success" size="heading">
          modBOARD
        </Text>
        {/* Which session this is: "you" in its rows, its name everywhere else. */}
        {c.who ? <Text dimColor> · </Text> : null}
        {c.who ? <Text dimColor>{c.who}</Text> : null}
      </Box>
    )
    // Then a Tasks heading that folds every group away, as Limits does, with
    // the board page's three totals beside it, so a folded board still says
    // where it stands.
    const tasksOpen = groupOpen(c.groupsOpen, 'tasks')
    const { Button } = c.ui
    const totals = (
      <Box marginBottom={tasksOpen ? 1 : 0}>
        <Button key="group-tasks" plain onPress={() => c.act.toggleGroup('tasks')}>
          <Text bold>{`${tasksOpen ? '▾' : '▸'} Tasks`}</Text>
        </Button>
        <Text dimColor> · </Text>
        <Text color={working > 0 ? 'success' : undefined} dimColor={!working}>{`${working} in progress`}</Text>
        <Text dimColor>{` · ${todo.length} waiting · ${done.length} done`}</Text>
      </Box>
    )
    // When the board stopped answering, right under the title: what is
    // below is old.
    const problem = Problem(c)
    if (!c.tasks.length)
      return (
        <Box flexDirection="column">
          {title}
          {problem}
          {/* Unread isn't empty: with the board not answering, say nothing about its tasks. */}
          {c.problem ? null : <Text dimColor>No tasks yet. Ask Claude to add some, or run `board add`.</Text>}
        </Box>
      )
    const groups = (
      [
        ['in-progress', c.tasks.filter(t => t.status === 'claimed')],
        ['partway', todo.filter(handoffWaiting)],
        ['not-started', todo.filter(t => !handoffWaiting(t))],
        ['done', done],
      ] as [GroupName, Task[]][]
    ).filter(([, list]) => list.length)
    // A kind column after the ID, as wide as the longest kind on the board,
    // then a gap, so titles line up from group to group. A board without
    // kinds has no column and looks as before.
    const kinds = groups.flatMap(([name, list]) => (name === 'done' ? list.slice(0, DONE_SHOWN) : list).map(t => kindOf(t)?.text.length ?? 0))
    const kindW = Math.max(0, ...kinds) ? Math.max(...kinds) + 2 : 0
    // The groups sit under the heading, two columns in, as Limits' bars do;
    // a very narrow pane keeps those columns for the rows.
    const indent = c.width >= 50 ? 2 : 0
    const inner = { ...c, width: c.width - indent }
    return (
      <Box flexDirection="column">
        {title}
        {problem}
        {totals}
        {tasksOpen && (
          <Box flexDirection="column" paddingLeft={indent}>
            {groups.map(([name, list], i) => {
              // Each group sits a blank line apart, which an open group above already leaves.
              const apart = i > 0 && !groupOpen(c.groupsOpen, groups[i - 1]![0])
              const group = Group(inner, name, list, i === groups.length - 1, kindW)
              return apart ? <Box marginTop={1}>{group}</Box> : group
            })}
          </Box>
        )}
      </Box>
    )
  },
}

import type { Note, Task } from '../../types'
import { apart, lineUnder, link, type Block, type Ctx } from './types'
import { agentWorked, branchOf, called, commitOf, goingQuiet, handedOffBy, handoffWaiting, heldFor, lastCheck, tilde } from './attention'
import { YELLOW } from './board'
import { KINDS, LOGO, PRESS } from './colours'

// Who a row is about. The group's heading says what they did ("In progress",
// "Unfinished"), so the row only names them. Warnings are what needs you:
// an agent gone quiet, or work left partway.
// `held`: how long they have had it, or how long ago it was finished.
function status(t: Task, { now }: Ctx): { text: string; warn: boolean; held?: string } {
  // A done task names who finished it: whoever wrote its verification note.
  if (t.status === 'done') {
    const by = t.notes.at(-1)?.by ?? ''
    return { text: called(by), warn: false, held: heldFor(t.notes.at(-1)?.at, now) }
  }
  if (t.claim) {
    const name = called(t.claim.owner)
    if (goingQuiet(t, now)) return { text: `${name} · idle`, warn: true }
    return { text: name, warn: false, held: heldFor(t.claim.since, now) }
  }
  if (handoffWaiting(t)) return { text: called(handedOffBy(t)), warn: true }
  // Not ready yet: what it waits on. Nobody can take it until that is done.
  if (t.waitingOn?.length) return { text: `waits on ${t.waitingOn.join(', ')}`, warn: false }
  return { text: '', warn: false }
}

// A label as the pane shows it. A kind shows by its value alone, in its
// colour when it is one the board knows: a feature pink, a bug red, a review
// violet, the same as the board page's tag chips. Any other kind grey. Other labels keep
// key=value, in grey.
// The CLI and the tools keep the full label (kind=bug), since agents filter by it.
// A task's kind, the first kind= label, as the pane shows it; or none.
export const kindOf = (t: Task) => {
  const k = (t.labels ?? []).find(l => l.startsWith('kind=') && l.length > 5)
  return k ? label(k) : undefined
}

export function label(l: string): { text: string; color?: string } {
  const [key, value] = l.split('=')
  if (key !== 'kind' || !value) return { text: l }
  return { text: value, color: KINDS[value] }
}

// What to press to have Claude take a task: it writes this in the prompt box,
// and the person sends it. On one line, whatever the title holds.
export function takeUp(c: Ctx, t: Task, key: string, label: 'start' | 'pick up') {
  const { Text } = c.ui
  const title = t.title.replace(/\s+/g, ' ').trim().slice(0, 200)
  return link(c, key, () => c.act.askClaude(`${label === 'start' ? 'Start' : 'Pick up'} ${t.id}: ${title}`), <Text color={PRESS}>{label}</Text>)
}

// What puts an agent to work, as the page, setup and the README say it.
const PUT_TO_WORK = 'take the next task on the board and do it'

// `kindW`: the width of the kind column after the ID, 0 when the group has no kinds.
function Row(c: Ctx, t: Task, kindW = 0) {
  const { Box, Button, Text } = c.ui
  const kind = kindW ? kindOf(t) : undefined
  // Handoff points and facts line up under the title's text, past its arrow
  // ("▾ "), as a group's rows sit under its heading's words.
  const under = 7 + kindW + 2
  const { text, warn, held } = status(t, c)
  // Work left partway shows its handoff under the title: what is done and what
  // is left, as the agent wrote it, one point a line where it used semicolons.
  const note = handoffWaiting(t) ? t.notes.at(-1)! : undefined
  const handoff = note ? note.text.replace(/^HANDOFF:\s*/, '') : ''
  const points = handoff.split(';').map(p => p.trim()).filter(Boolean)
  // What anyone can take: ready, or left partway.
  const free = t.status !== 'todo' || (!note && t.waitingOn?.length) ? null : note ? 'pick up' : 'start'
  // A task with a handoff opens and closes by its title; closed until opened.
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
            title with a handoff. Other titles plain; yours says "you", bold, at the right. */}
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
          {/* "you" stands out from the agents' names, as on the page. */}
          <Text color={warn ? YELLOW : undefined} bold={text === 'you'} dimColor={!warn && text !== 'you'}>
            {text}
          </Text>
          {held ? <Text dimColor>{` · ${held}`}</Text> : null}
        </Box>
      )}
      {free ? (
        <Box key={`take-box-${t.id}`} marginLeft={2} flexShrink={0}>
          {takeUp(c, t, `take-${t.id}`, free)}
        </Box>
      ) : null}
    </Box>
  )
  if (!handoff || !open) return row
  return (
    <Box flexDirection="column">
      {row}
      {/* The handoff under the title, then, a blank line apart, its facts. */}
      <Box flexDirection="column">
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
        <Box key={`path-${t.id}`} flexDirection="column">
          <Box>
            <Box width={LABEL} flexShrink={0}>
              <Text dimColor>path</Text>
            </Box>
            <Box flexGrow={1} flexShrink={1}>
              {/* The path is the button: a press copies a cd to it, and it says
                  ✓ copied for a moment. Cut from the start: the worktree's own
                  folder is what tells them apart. Underlined under the pointer. */}
              {link(
                c,
                `copy-${t.id}`,
                press => c.act.copyPath(t.id, where.worktree, press.surface),
                <Text color={copied ? 'success' : PRESS} wrap="truncate" {...lineUnder(c.surface)}>
                  {copied ? '✓ copied' : cutStart(tilde(where.worktree, c.home), c.width - INDENT - (under - 7))}
                </Text>,
              )}
            </Box>
          </Box>
        </Box>
      )}
      {where?.files?.length ? Fact(c, 'files', fileList(where.files, c.width - INDENT - (under - 7))) : null}
      {check && Fact(c, 'check', passed)}
    </Box>
  )
}

// As on the page: what was just finished, then more of it a press at a time.
export const DONE_FIRST = 5
const DONE_STEP = 50

// The groups, each a heading that opens and closes like the task file's.
// What needs you starts open; what nobody has started, and what is done, start
// closed, one line with its count, so the pane fits on screen.
export const GROUPS = {
  // All the task groups at once, under one Tasks heading; folded, the totals.
  tasks: { title: 'Tasks', open: true },
  'in-progress': { title: 'In progress', open: true },
  partway: { title: 'Unfinished', open: true },
  // The page's words: Ready can be claimed now, Waiting waits on another task.
  // Its key is still `not-started`, as kept in older sessions.
  'not-started': { title: 'Ready', open: false },
  waiting: { title: 'Waiting', open: false },
  done: { title: 'Done', open: false },
  // Not a task group: the pane's bars (context, the 5-hour limit), folded the
  // same way. See register.tsx.
  limits: { title: 'Limits', open: false },
  // The pixel clock, with its weather and alarm (see pixel.tsx).
  clock: { title: 'Clock', open: true },
  // Where the project stands: ready-made blocks and your command blocks
  // (see checks.tsx). Its key is still `checks`, as kept in older sessions.
  checks: { title: 'Project', open: false },
  // What agents may do without asking (see access.tsx).
  access: { title: 'Access', open: true },
} as const
export type GroupName = keyof typeof GROUPS

// Whether a task's handoff shows: as the person last left it, else closed.
export const taskOpen = (chosen: Record<string, boolean>, id: string) => chosen[`task:${id}`] ?? false
// Whether a group is open: as the person last left it, else its default. A row
// that opens (access.tsx) is kept the same way, and starts closed.
export const groupOpen = (chosen: Record<string, boolean>, name: GroupName) => chosen[name] ?? GROUPS[name]?.open ?? false

// A heading that is a button ("▾ In progress · 2"), then, open, all its rows.
function Group(c: Ctx, name: GroupName, list: Task[], last = false, kindW = 0) {
  const { Box, Button, Text } = c.ui
  if (!list.length) return null
  const open = groupOpen(c.groupsOpen, name)
  // Done only grows: the newest few, then how many more a press opens here. What
  // isn't shown isn't drawn, so thousands done open as fast as a new board.
  const shown = name === 'done' ? list.slice(0, c.doneShown) : list
  const more = list.length - shown.length
  const apartBy = c.surface === 'desktop' ? 3 : 0
  const words = (text: string) => <Text color={PRESS} {...lineUnder(c.surface)}>{text}</Text>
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
        // Its rows sit under the heading, with a blank line after them, so each
        // open group reads as its own block; the last leaves that to what follows.
        <Box flexDirection="column" marginBottom={last ? 0 : 1}>
          <Box flexDirection="column" paddingLeft={2}>
            {/* A handoff that is open stands apart from the tasks around it. */}
            {shown.map((t, i) => (name === 'partway' && i > 0 && (taskOpen(c.groupsOpen, t.id) || taskOpen(c.groupsOpen, shown[i - 1]!.id)) ? <Box marginTop={1}>{Row(c, t, kindW)}</Box> : Row(c, t, kindW)))}
          </Box>
          {name === 'done' && list.length > DONE_FIRST ? (
            // A hover lights all that is in the nearest box with a key, so each
            // link has one of its own. On the desktop a gap parts the two: a pill
            // would touch a dot.
            <Box paddingLeft={2} columnGap={apartBy}>
              {more > 0 ? <Box key="done-more-box">{link(c, 'done-more', () => c.act.showDone(c.doneShown + DONE_STEP), words(`… ${Math.min(more, DONE_STEP)} more`))}</Box> : null}
              {!apartBy && more > 0 && shown.length > DONE_FIRST ? <Text dimColor>{' · '}</Text> : null}
              {shown.length > DONE_FIRST ? <Box key="done-less-box">{link(c, 'done-less', () => c.act.showDone(DONE_FIRST), words('show less'))}</Box> : null}
            </Box>
          ) : null}
        </Box>
      )}
    </Box>
  )
}

// The panel's title: the logo and which session this is, then, at the right
// end, what opens the board's page. That one is always there: where the line is
// short it is shorter, and then the session's name gives way to it. The
// panel draws it, first, whatever the blocks' order (register.tsx).
const BROWSER = ['open in browser ›', 'browser ›']
export const Title = (c: Ctx) => {
  const { Box, Text } = c.ui
  // The pane pads a column each side, and two keep the ends apart.
  const room = c.width - 4 - 'modBOARD'.length
  const name = c.who ? ` · ${c.who}` : ''
  const opens = BROWSER.find(b => room >= name.length + b.length) ?? BROWSER[1]!
  const who = c.who && room >= name.length + opens.length
  return (
    <Box marginBottom={apart(c.surface)}>
      {/* The logo's green, bold: the pane's name, a heading where the
          surface has sizes (the terminal has one). */}
      <Text bold color={LOGO} size="heading">
        modBOARD
      </Text>
      {/* Which session this is, by the name its rows have. */}
      {who ? <Text dimColor> · </Text> : null}
      {who ? <Text dimColor>{c.who}</Text> : null}
      <Box key="open-browser-box" flexGrow={1} justifyContent="flex-end">
        {link(c, 'open-browser', press => c.act.openPage(press.surface), <Text color={PRESS} {...lineUnder(c.surface)}>{opens}</Text>)}
      </Box>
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
  open: c => !c.tasks.length || groupOpen(c.groupsOpen, 'tasks'),
  pane: c => {
    const { Box, Text } = c.ui
    const todo = c.tasks.filter(t => t.status === 'todo')
    const working = c.tasks.filter(t => t.status === 'claimed')
    const blocked = (t: Task) => !!t.waitingOn?.length
    const ready = todo.filter(t => !handoffWaiting(t) && !blocked(t))
    const waiting = todo.filter(t => !handoffWaiting(t) && blocked(t))
    // Most recently finished first: what was just done is what you look for.
    const done = c.tasks.filter(t => t.status === 'done').sort((a, b) => (b.notes.at(-1)?.at ?? '').localeCompare(a.notes.at(-1)?.at ?? ''))
    // A Tasks heading that folds every group away, as Limits does. Open, each
    // group counts its own; folded, the totals say where the board stands.
    // Unfinished isn't among them: Needs you, above, names it.
    const tasksOpen = groupOpen(c.groupsOpen, 'tasks')
    const { Button } = c.ui
    // A total of none says nothing, so it is left out.
    const rest = [ready.length && `${ready.length} ready`, waiting.length && `${waiting.length} waiting`, done.length && `${done.length} done`].filter(Boolean).join(' · ')
    const totals = (
      <Box>
        <Button key="group-tasks" plain onPress={() => c.act.toggleGroup('tasks')}>
          <Text bold>{`${tasksOpen ? '▾' : '▸'} Tasks`}</Text>
        </Button>
        {!tasksOpen && working.length ? <Text dimColor> · </Text> : null}
        {!tasksOpen && working.length ? <Text color="success">{`${working.length} in progress`}</Text> : null}
        {!tasksOpen && rest ? <Text dimColor>{` · ${rest}`}</Text> : null}
      </Box>
    )
    if (!c.tasks.length)
      return (
        <Box flexDirection="column">
          {/* Unread isn't empty: with the board not answering, say nothing about its tasks. */}
          {c.problem ? null : (
            // The first screen: one thing to do, in the words to say.
            <Box flexDirection="column" paddingLeft={2}>
              <Text bold>Give your agents their first task.</Text>
              <Box marginTop={1} flexWrap="wrap" columnGap={2}>
                <Text dimColor>Tell Claude:</Text>
                <Text>"add a task: build the login page"</Text>
              </Box>
            </Box>
          )}
        </Box>
      )
    const groups = (
      [
        ['in-progress', working],
        ['partway', todo.filter(handoffWaiting)],
        ['not-started', ready],
        ['waiting', waiting],
        ['done', done],
      ] as [GroupName, Task[]][]
    ).filter(([, list]) => list.length)
    // A kind column after the ID, as wide as the longest kind on the board,
    // then a gap, so titles line up from group to group. A board without
    // kinds has no column and looks as before.
    const kinds = groups.flatMap(([name, list]) => (name === 'done' ? list.slice(0, c.doneShown) : list).map(t => kindOf(t)?.text.length ?? 0))
    const kindW = Math.max(0, ...kinds) ? Math.max(...kinds) + 2 : 0
    // The groups sit under the heading, two columns in, as Limits' bars do;
    // a very narrow pane keeps those columns for the rows.
    const indent = c.width >= 50 ? 2 : 0
    const inner = { ...c, width: c.width - indent }
    return (
      <Box flexDirection="column">
        {totals}
        {tasksOpen && (
          <Box flexDirection="column" paddingLeft={indent}>
            {groups.map(([name, list], i) => Group(inner, name, list, i === groups.length - 1, kindW))}
          </Box>
        )}
        {/* Until an agent has worked here: how to put one to work. Pressed, the
            words go in the prompt box, as start and pick up do. */}
        {tasksOpen && ready.length && !agentWorked(c.tasks) ? (
          <Box key="tell-box" marginTop={1} paddingLeft={2} flexWrap="wrap" columnGap={2}>
            <Text dimColor>Tell Claude:</Text>
            {link(c, 'tell', () => c.act.askClaude(PUT_TO_WORK), <Text color={PRESS} {...lineUnder(c.surface)}>{`"${PUT_TO_WORK}"`}</Text>)}
          </Box>
        ) : null}
      </Box>
    )
  },
}

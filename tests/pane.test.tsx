import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { splitProblem } from '../hooks/blocks/problem'
import { LOOKS, lookOf } from '../lib/colours.mjs'

import type { Task, TaskFile, Where } from '../types'

const task = (id: string, status: Task['status'], owner?: string): Task => ({
  id,
  title: `title of ${id}`,
  description: '',
  status,
  claim: owner ? { owner, since: '2026-10-12T00:00:00Z', expiresAt: '2099-01-01T00:00:00Z' } : null,
  notes: [],
})

const NOW = Date.parse('2026-10-12T09:41:00')

// The test stands for the host: the clock, the session, the environment and the
// board CLI, which answers from `tasks` and refuses the names in `taken`.
function host(
  on: On,
  tasks: Task[],
  {
    agent,
    taken = [],
    effort,
    envEffort,
    modelEffort,
    taskfile = { file: null, items: [] },
    broken = { now: false },
    untrusted = false,
    ready,
    home,
    live = [{ name: 'codex', lastSeen: '' }],
    time,
    shell,
    ringTaken = false,
    entrypoint,
    allowctl, opens, unrunnable,
    alarmsFile,
    board,
    chosen = { now: {} },
    slow = {},
    page = 'http://127.0.0.1:4477/',
    weatherAt,
  }: { weatherAt?: { now: any }; page?: string; chosen?: { now: Record<string, string> }; slow?: { save?: (name: string) => Promise<void> }; board?: { dir: string }; alarmsFile?: SharedAlarmsFile; allowctl?: (argv: string[]) => any; opens?: string[][]; unrunnable?: { now: boolean }; ringTaken?: boolean; entrypoint?: string; ready?: { list: any[]; values?: Record<string, any>; hang?: Set<string>; refuse?: boolean }; untrusted?: boolean; time?: { now: number }; shell?: { failing: Set<string> }; live?: { name: string; lastSeen: string }[]; home?: string; agent?: string; taken?: string[]; effort?: string; envEffort?: string; modelEffort?: string; taskfile?: TaskFile; broken?: { now: boolean } } = {},
) {
  const calls: string[][] = []
  let sharedTimer: any = null
  // Claude Code's own /model and /effort, which the model and effort blocks run.
  let model = 'claude-sonnet-5-5'
  on('session.model', () => ({ value: model }))
  on('ui.status', () => ({ value: undefined }))
  on('command.run', { command: 'model' } as any, (_$, e: any) => {
    calls.push(['/model', e.args])
    model = `claude-${e.args}-5-5`
    return { text: `Set model to ${e.args}` }
  })
  // Claude Code's compaction, which the compact button calls.
  on('session.compact', () => {
    calls.push(['/compact'])
    return { skip: 'test' }
  })
  on('command.run', { command: 'effort' } as any, (_$, e: any) => {
    calls.push(['/effort', e.args])
    return { text: `Set effort to ${e.args}` }
  })
  on('session.start', (_$, e: any) => ({ cwd: e.cwd }))
  on('tool.register', (_$, e: any) => ({ value: { tool: `mcp__modboard__${e.name}` } }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('clock.now', () => ({ value: time?.now ?? NOW }))
  on('session.id', () => ({ value: 'aaaa1111-2222-3333-4444-555566667777' }))
  on('env.get', (_$, e: any) => ({ value: e.name === 'HOME' ? home : e.name === 'BOARD_AGENT' ? agent : e.name === 'CLAUDE_CODE_EFFORT_LEVEL' ? envEffort : e.name === 'CLAUDE_CODE_ENTRYPOINT' ? entrypoint : undefined }))
  // The effortLevel setting, which /effort saves: where a session starts.
  on('settings.read', () => ({ value: { ...(effort === undefined ? {} : { effortLevel: effort }), ...(modelEffort ? { modelSettings: { 'claude-sonnet-5-5': { effortLevel: modelEffort } } } : {}) } }))
  on('process.run', (_$, e: any) => {
    const argv: string[] = [...e.argv]
    if (argv[0] === 'allowctl' && allowctl) return allowctl(argv)
    // Only a machine that can open a file does (`opens`).
    if (argv[0] === 'open' || argv[0] === 'xdg-open') {
      opens?.push(argv)
      return { value: { exitCode: opens ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    // The board can't be read because the CLI can't start (its folder gone, no node).
    if (unrunnable?.now && argv[2] === 'view') return Promise.reject(new Error('spawn ENOENT')) as any
    calls.push(argv)
    // Ready-made blocks (board blocks): the registry, on/off, and one block's line.
    if (argv[2] === 'blocks') {
      const ok = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
      const list = ready?.list ?? []
      if (argv[3] === '--all') return ok(JSON.stringify({ all: list }))
      if (argv[3] === 'on' || argv[3] === 'off') {
        if (ready?.refuse) return { value: { exitCode: 1, stdout: '', stderr: 'board: could not save your settings', isStdoutTruncated: false, isStderrTruncated: false } }
        const b = list.find(x => x.id === argv[4])
        if (b) b.enabled = argv[3] === 'on'
        return ok(JSON.stringify({ id: argv[4], enabled: argv[3] === 'on' }))
      }
      if (argv[3] === 'run') {
        if (ready?.hang?.has(argv[4]!)) return new Promise(() => {}) as any
        return ok(JSON.stringify(ready?.values?.[argv[4]!] ?? { id: argv[4], state: 'ok', text: `${argv[4]} line` }))
      }
    }
    // A board that names a storage block it may not run: every board command exits
    // 12, and one with --json says why as JSON on stdout, as the CLI does.
    if (untrusted && argv[1]?.endsWith('board.mjs')) {
      const error = 'storage block "./cloned.mjs" is a file in this project, and modBOARD only runs blocks you installed yourself: read it, then run board block add at a terminal. The block: /repo/.modboard/cloned.mjs, named in /repo/.modboard/config.json'
      return { value: argv.includes('--json') ? { exitCode: 12, stdout: JSON.stringify({ error, code: 12 }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } : { exitCode: 12, stdout: '', stderr: `board: ${error}`, isStdoutTruncated: false, isStderrTruncated: false } }
    }
    // A board that cannot be read, while `broken.now` says so.
    if (argv[2] === 'view' && broken.now)
      return { value: { exitCode: 1, stdout: '', stderr: 'board: cannot read .modboard/board.json', isStdoutTruncated: false, isStderrTruncated: false } }
    // board colours <look>: puts one on, or says there is none.
    if (argv[2] === 'colours') {
      const answer = () => {
        const l = broken.now ? undefined : LOOKS.find(x => x.name === argv[3])
        if (l) chosen.now = l.colours
        const out = l ? { colours: l.colours, look: l.name, looks: LOOKS } : { error: 'your settings are busy; try again', code: 1 }
        return { value: { exitCode: l ? 0 : 1, stdout: JSON.stringify(out), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      }
      return slow.save ? (slow.save(argv[3]!).then(answer) as any) : answer()
    }
    // board open: the Board in the browser.
    if (argv[2] === 'open' && argv[3] === '--print') return { value: { exitCode: 0, stdout: `${page}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (argv[2] === 'open') return { value: { exitCode: 0, stdout: 'opened http://127.0.0.1:4477/ in your browser\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    // board weather: the place your settings hold.
    if (argv[2] === 'weather' && weatherAt && argv[3] === '--json') return { value: { exitCode: 0, stdout: JSON.stringify(weatherAt.now), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    // board sync: the files the mod watches.
    if (argv[2] === 'sync') return { value: { exitCode: 0, stdout: JSON.stringify({ board: '/repo/.modboard/board.json', alarms: '/home/.config/modboard/alarms.json', taskfile: null, ...(weatherAt ? { settings: '/home/.config/modboard/settings.json' } : {}) }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    // The shared alarms file (board alarm), as lib/alarms.mjs keeps it: which
    // chat is in use, and today's ring.
    if (argv[2] === 'alarm' && alarmsFile) {
      const f = alarmsFile
      const flag = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1]! : undefined)
      let out: any = { times: f.times, days: {}, once: f.once, rang: f.rang, active: f.active }
      if (argv[3] === 'off') {
        f.times = f.times.filter(t => t !== argv[4])
        f.once = f.once.filter(r => r.at !== argv[4])
        out = {}
      } else if (flag('--active')) f.active = out = flag('--active')!
      else if (flag('--leave')) f.active = f.active === flag('--leave') ? null : f.active
      else if (flag('--stop')) f.rang = out = { key: flag('--stop')!, stopped: true }
      else if (flag('--ring')) {
        const key = `2026-10-12 ${flag('--ring')}`
        const stopped = f.rang?.key === key && f.rang.stopped
        if (!stopped) f.rang = { key, stopped: false }
        out = { key, stopped, sound: !stopped && (!f.active || f.active === flag('--by')) }
      }
      return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    // The shared timer (board timer): minutes start it, off stops it.
    if (argv[2] === 'timer') {
      if (argv[3] === '--take') {
        // ringTaken: another display asked first.
        const mine = !ringTaken && !!sharedTimer && !sharedTimer.rang && String(sharedTimer.endsAt) === argv[4]
        if (mine) sharedTimer = { ...sharedTimer, rang: true }
        return { value: { exitCode: 0, stdout: JSON.stringify({ ring: mine }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      }
      if (argv[3] === 'off') sharedTimer = null
      else if (argv[3] && argv[3] !== '--json') {
        const note = argv.includes('--note') ? argv[argv.indexOf('--note') + 1] : undefined
        sharedTimer = { endsAt: (time?.now ?? NOW) + Number(argv[3]) * 60_000, min: Number(argv[3]), ...(note ? { note } : {}) }
      }
      return { value: { exitCode: 0, stdout: JSON.stringify({ timer: sharedTimer }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    const refused = argv[2] === 'register' && taken.includes(argv[3]!)
    // A command block's shell: `echo x` prints x, `false` fails.
    if (argv[0] === 'sh') {
      const cmd = argv[2]!
      const failed = cmd === 'false' || (shell?.failing.has(cmd) ?? false)
      return { value: { exitCode: failed ? 1 : 0, stdout: failed ? '' : `\n${cmd.replace(/^echo /, '')}\nsecond line`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    const stdout =
      argv[2] === 'view'
        ? JSON.stringify({ ...(board ? { dir: board.dir } : {}), tasks, agents: live, look: { colours: chosen.now, look: lookOf(chosen.now), looks: LOOKS } })
        : argv[2] === 'taskfile'
          ? JSON.stringify(taskfile)
          : argv[2] === 'join'
            ? JSON.stringify({ name: 'claude 1' })
            : 'ok'
    return {
      value: {
        exitCode: refused ? 7 : 0,
        stdout: refused ? '' : stdout,
        stderr: refused ? 'board: the name is in use' : '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  return calls
}

const START = { cwd: '/repo', surface: 'terminal', isInteractive: true } as const
const PANE = { component: 'Pane', requestId: 'modboard', props: { title: 'modboard', bodyColumns: 60 } } as const
const texts = async (ui: any) => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text)
// What a panel without Tasks shows under its title.
const under = async (ui: any) => {
  const shown = (await texts(ui)) as string[]
  const end = shown.findIndex(t => t.endsWith('browser ›'))
  expect([shown[0], end === 1 || end === 3]).toEqual(['modBOARD', true])
  return shown.slice(end + 1)
}
// How the text that says just this is drawn; find() also takes one that holds it.
const exactly = async (ui: any, text: string) => (await ui.findAll({ type: 'Text' })).find((t: any) => t.text === text)?.props

const BAND = { component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 3, bodyColumns: 100 } } as const
// The band without the model and effort switches, for tests about the rest of it.
const QUIET = { options: { band: 'summary,usage' } } as any
// The band with the model and effort switches, which are off by default.
const FULL = { options: { band: 'summary,usage,model,effort' } } as any
const inMinutes = (m: number) => new Date(NOW + m * 60_000).toISOString()
const handedOff = (id: string, by: string): Task => ({ ...task(id, 'todo'), notes: [{ at: '', by, text: 'HANDOFF: part 1 done' }] })

const label = async (ui: any, key: string) => (await ui.find({ key }))?.props.label
// The task file's heading as it reads: the button's name, then its grey count.
const heading = async (ui: any) => {
  const texts_ = (await texts(ui)) as string[]
  return (await label(ui, 'taskfile')) + (texts_.find(t => /^ · ((\d+ of )?\d+ open( · \d+ P\d)?|all done)$/.test(t)) ?? '')
}

test('the pane groups in progress, then ready, then done', async ($, on) => {
  host(on, [
    task('T-002', 'todo'),
    { ...task('T-001', 'claimed', 'claude 1'), claim: { owner: 'claude 1', since: '', expiresAt: inMinutes(11) } },
    task('T-003', 'claimed', 'codex'),
    task('T-004', 'done'),
  ])
  await $.session.start(START)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'modboard', surface, ...PANE, props: { ...PANE.props, bodyColumns: 80 } } as any)
    // Each group's heading is a button that says how many it holds. What is
    // in progress starts open; what nobody has started starts closed.
    expect(await label(ui, 'group-in-progress')).toBe('▾ In progress')
    expect(await texts(ui)).toContain(' · 2')
    expect(await label(ui, 'group-not-started')).toBe('▸ Ready')
    expect(await texts(ui)).toContain(' · 1')
    let shown = await texts(ui)
    expect(shown.indexOf('title of T-001')).toBeLessThan(shown.indexOf('title of T-003'))
    expect(shown).not.toContain('title of T-002')
    // The heading says what is happening; the row only says who.
    expect(shown).toContain('claude 1')
    expect(shown).toContain('codex')
    expect(shown.some((t: string) => t.includes('on it'))).toBe(false)
    // A lease with time to spare says nothing; only one that needs you does.
    expect(shown.some((t: string) => /unfinished|responding|idle/.test(t))).toBe(false)
    // Done is a group too, closed until pressed.
    expect(await label(ui, 'group-done')).toBe('▸ Done')
    expect(shown).not.toContain('title of T-004')
    // Pressed, a closed group opens; pressed again, it closes.
    await ui.press({ key: 'group-not-started' })
    expect(await label(ui, 'group-not-started')).toBe('▾ Ready')
    expect(await texts(ui)).toContain(' · 1')
    shown = await texts(ui)
    expect(shown.indexOf('title of T-003')).toBeLessThan(shown.indexOf('title of T-002'))
    await ui.press({ key: 'group-in-progress' })
    expect(await texts(ui)).not.toContain('title of T-001')
    await ui.press({ key: 'group-not-started' })
    await ui.press({ key: 'group-in-progress' })
    await ui.unmount()
  }
})

test('the pane flags a handoff nobody picked up and a claim going quiet', async ($, on) => {
  host(on, [
    handedOff('T-005', 'frontend'),
    { ...task('T-006', 'claimed', 'codex'), claim: { owner: 'codex', since: '', expiresAt: inMinutes(3) } },
  ])
  await $.session.start(START)
  const wide = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 80 } } as any)
  await wide.press({ key: 'task-T-005' })
  // Who stopped, and under the title, their handoff: what is done and what is left.
  expect(await texts(wide)).toContain('frontend')
  expect(await texts(wide)).toContain('part 1 done')
  expect((await texts(wide)).some((t: string) => /see its note|HANDOFF/.test(t))).toBe(false)
  await wide.unmount()
  // Narrow, it still says who stopped.
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = await texts(ui)
  // What needs you starts open.
  expect(await label(ui, 'group-partway')).toBe('▾ Unfinished')
    expect(await texts(ui)).toContain(' · 1')
  expect(shown).toContain('frontend')
  expect(shown).toContain('codex · idle')
  // Its id is grey like every other; the name beside it is what is yellow.
  expect((await ui.find({ type: 'Text', text: 'T-005' }))?.props.dimColor).toBe(true)
  expect(await ui.find({ type: 'Text', text: ' T-005 ' })).toBeUndefined()
  expect(await ui.find({ key: 'group-not-started' })).toBeUndefined()
})

test('a handoff written with semicolons shows one point a line', async ($, on) => {
  host(on, [{ ...task('T-005', 'todo'), notes: [{ at: '', by: 'claude 1', text: 'HANDOFF: layout done in src/settings.tsx; saving is not wired yet' }] }])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 80 } } as any)
  await ui.press({ key: 'task-T-005' })
  const shown = await texts(ui)
  expect(shown).toContain('· layout done in src/settings.tsx')
  expect(shown).toContain('· saving is not wired yet')
  // The points start under the title's words, past its arrow ("▾ "): the
  // ID's 7 columns, then the arrow's 2.
  const pads = ((await ui.findAll({ type: 'Box' })) as any[]).map(x => x.props.paddingLeft).filter(Boolean)
  expect(pads).toContain(9)
  expect(pads).not.toContain(7)
  await ui.unmount()
})

test('a kind shows by its value in a column after the ID: feature pink, bug red, review violet, any other kind grey; other labels keep key=value after the title', async ($, on) => {
  host(on, [
    { ...task('T-001', 'todo'), labels: ['kind=feature'] },
    { ...task('T-002', 'todo'), labels: ['kind=bug', 'area=auth'] },
    { ...task('T-003', 'todo'), labels: ['kind=review'] },
    { ...task('T-004', 'todo'), labels: ['kind=docs'] },
  ])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  await ui.press({ key: 'group-not-started' })
  const shown = (await texts(ui)) as string[]
  expect(shown.some(t => t.includes('kind='))).toBe(false)
  // The label's own Text, not the title line that holds it.
  const colour = async (text: string) => ((await ui.findAll({ type: 'Text' })) as any[]).find(t => t.text === text)?.props
  expect((await colour('feature'))?.color).toBe('#C0509A')
  expect((await colour('bug'))?.color).toBe('#D64545')
  expect((await colour('review'))?.color).toBe('#8A7BC0')
  expect((await colour('docs'))?.dimColor).toBe(true)
  expect((await colour('  area=auth'))?.dimColor).toBe(true)
  // The kind sits after the ID, the title after the kind.
  const at = (text: string) => shown.indexOf(text)
  expect(at('T-002')).toBeLessThan(at('bug'))
  expect(at('bug')).toBeLessThan(shown.findIndex(t => t.startsWith('title of T-002')))
  await ui.unmount()
})

test('no task title is bold; yours says you, bold, at the right, and each agent its name, this session too', async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex'), task('T-002', 'claimed', 'claude 1'), task('T-003', 'todo'), task('T-004', 'claimed', 'human')])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  await ui.press({ key: 'group-not-started' })
  for (const id of ['T-001', 'T-002', 'T-003']) expect((await ui.find({ type: 'Text', text: `title of ${id}` }))?.props.bold).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: '▾ In progress' }))?.props.bold).toBe(true)
  expect(await exactly(ui, 'you')).toMatchObject({ bold: true, dimColor: false })
  for (const agent of ['codex', 'claude 1']) {
    expect((await exactly(ui, agent))?.dimColor).toBe(true)
    expect((await exactly(ui, agent))?.bold).toBeFalsy()
  }
  expect(await texts(ui)).not.toContain('human')
  await ui.unmount()
})

test('a group with no kinds has no kind column, so the board looks as before', async ($, on) => {
  host(on, [task('T-001', 'todo'), { ...task('T-002', 'todo'), labels: ['area=auth'] }])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  await ui.press({ key: 'group-not-started' })
  const widths = ((await ui.findAll({ type: 'Box' })) as any[]).map(b => b.props.width).filter(w => w !== undefined)
  // Only the ID column (7) on a task row: no kind column beside it.
  expect(widths.filter((w: number) => w === 7).length).toBe(2)
  expect(widths.some((w: number) => w === 9 || w === 6)).toBe(false)
  expect(await texts(ui)).toContain('  area=auth')
  await ui.unmount()
})

test('a task not ready yet says what it waits on, and labels show beside the title', async ($, on) => {
  host(on, [{ ...task('T-002', 'todo'), after: ['T-001'], waitingOn: ['T-001'], labels: ['kind=bug'] }, task('T-001', 'claimed', 'codex')])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 80 } } as any)
  // It can't be claimed, so it isn't under Ready.
  expect(await ui.find({ key: 'group-not-started' })).toBeUndefined()
  await ui.press({ key: 'group-waiting' })
  const shown = await texts(ui)
  expect(shown).toContain('▾ Waiting')
  expect(shown).toContain('waits on T-001')
  expect(shown).toContain('bug')
  // Waiting is not a warning: nothing has gone wrong.
  expect((await ui.find({ type: 'Text', text: 'waits on T-001' }))?.props.color).toBeUndefined()
  await ui.unmount()
})

const WHERE = { worktree: '/Users/me/code/app-login', branch: 'login', commit: 'a1b2c3d', dirty: true }
const checked = (where: Where) => ({ at: '', by: 'claude 1', text: 'CHECKED: npm test', check: { cmd: 'npm test', ran: true }, where })

test('under a handoff, where the work is, its path from ~, and the last check that passed', async ($, on) => {
  host(on, [
    { ...task('T-005', 'todo'), notes: [checked({ ...WHERE, dirty: false }), { at: '', by: 'claude 1', text: 'HANDOFF: form done; api left', where: WHERE }] },
    { ...task('T-006', 'todo'), notes: [checked({ ...WHERE, commit: '0ld0ld0' }), { at: '', by: 'codex 1', text: 'HANDOFF: started', where: { ...WHERE, dirty: false } }] },
    { ...task('T-007', 'todo'), notes: [{ at: '', by: 'codex 1', text: 'HANDOFF: outside git' }] },
  ], { home: '/Users/me' })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  for (const id of ['T-005', 'T-006', 'T-007']) await ui.press({ key: `task-${id}` })
  const shown = await texts(ui)
  for (const label of ['where', 'path', 'check']) expect(shown).toContain(label)
  expect(shown).toContain('login @ a1b2c3d, uncommitted changes')
  expect(shown).toContain('~/code/app-login')
  expect(shown.some((t: string) => /^copy/.test(t))).toBe(false)
  // Checked before the work left uncommitted; then, checked at an older commit.
  expect(shown).toContain('npm test passed at a1b2c3d, before uncommitted changes')
  expect(shown).toContain('npm test passed at 0ld0ld0 (before later changes)')
  // Grey labels, plain values.
  expect((await ui.find({ type: 'Text', text: 'where' }))?.props.dimColor).toBe(true)
  expect((await ui.find({ type: 'Text', text: 'login @ a1b2c3d, uncommitted changes' }))?.props.dimColor).toBeFalsy()
  // The path is pressed, so it is blue; the facts are one under the other.
  expect((await exactly(ui, '~/code/app-login'))?.color).toBe('#4F86B8')
  expect((await ui.find({ key: 'path-T-005' }))?.props.marginTop).toBeUndefined()
  // The path shows once; a handoff made outside git has no facts.
  expect(shown.filter((t: string) => t.includes('app-login'))).toHaveLength(2)
  expect(shown.filter((t: string) => t === 'where')).toHaveLength(2)
  await ui.unmount()
  // Narrow, the path is cut from the start to fit, its own folder kept.
  const narrow = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 30 } } as any)
  expect((await texts(narrow)).filter((t: string) => /^….*app-login$/.test(t) && t.length <= 12)).toHaveLength(2)
  await narrow.unmount()
})

test('a handoff the board wrote for a session that went away names that agent, and marks its place stale', async ($, on) => {
  host(on, [
    {
      ...task('T-005', 'todo'),
      notes: [
        checked({ ...WHERE, dirty: false }),
        { at: '', by: 'board', text: 'HANDOFF: claude 1 stopped responding (its session went silent); read the notes above', where: { ...WHERE, dirty: false, stale: true } },
      ],
    },
  ])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  await ui.press({ key: 'task-T-005' })
  const shown = await texts(ui)
  expect(await label(ui, 'group-partway')).toBe('▾ Unfinished')
  expect(shown).toContain('claude 1')
  expect(shown).not.toContain('board')
  expect(shown).toContain('login @ a1b2c3d · last known, may be stale')
  expect(shown).toContain('npm test passed at a1b2c3d')
  await ui.unmount()
})

test('pressing the path puts a cd to the worktree on the clipboard, and says so for a moment', async ($, on) => {
  host(on, [{ ...task('T-005', 'todo'), notes: [{ at: '', by: 'claude 1', text: 'HANDOFF: half done', where: { ...WHERE, worktree: "/w/it's here" } }] }])
  const copies: string[] = []
  on('ui.copy', (_$, e: any) => {
    copies.push(e.text)
    return { value: { isCopied: true } }
  })
  // The moment ✓ copied shows lasts until the test lets it pass.
  let pass = () => {}
  on('clock.sleep', () => new Promise(resolve => (pass = () => resolve({ value: undefined }))) as any)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  await ui.press({ key: 'task-T-005' })
  const pressed = ui.press({ key: 'copy-T-005' })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(copies).toEqual([`cd '/w/it'\\''s here'`])
  expect(await texts(ui)).toContain('✓ copied')
  // The path gives way to ✓ copied, then comes back.
  expect(await texts(ui)).not.toContain("/w/it's here")
  pass()
  await pressed
  expect(await texts(ui)).toContain("/w/it's here")
  expect(await texts(ui)).not.toContain('✓ copied')
  await ui.unmount()
})

test("a handoff starts folded to its title; pressing it shows it, and again hides it", async ($, on) => {
  host(on, [{ ...task('T-005', 'todo'), notes: [{ at: '', by: 'claude 1', text: 'HANDOFF: half done; tests left', where: WHERE }] }])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  // The title that opens is bold, as the group headings that open are.
  expect(((await ui.findAll({ type: 'Text' })) as any[]).filter(t => t.text === 'title of T-005').map(t => t.props.bold)).toContain(true)
  // The headings' arrow before it, bold white as they are, says it opens and whether it is open.
  const arrow = async () => ((await ui.findAll({ type: 'Text' })) as any[]).find(t => t.text === '▾ ' || t.text === '▸ ')?.props
  // Folded to start with: Needs you has said it stopped.
  expect((await texts(ui)).some((t: string) => t === '▸ ')).toBe(true)
  expect((await texts(ui)).join('\n')).not.toContain('tests left')
  await ui.press({ key: 'task-T-005' })
  expect((await texts(ui)).join('\n')).toContain('tests left')
  expect((await texts(ui)).join('\n')).toContain('/Users/me/code/app-login')
  expect((await arrow())?.bold).toBe(true)
  expect((await arrow())?.dimColor).toBeFalsy()
  expect((await texts(ui)).some((t: string) => t === '▾ ')).toBe(true)
  await ui.press({ key: 'task-T-005' })
  expect((await texts(ui)).some((t: string) => t === '▸ ')).toBe(true)
  expect((await texts(ui)).join('\n')).not.toContain('tests left')
  expect((await texts(ui)).join('\n')).not.toContain('/Users/me/code/app-login')
  // The title stays, so it can be pressed again.
  expect((await texts(ui)).join('\n')).toContain('T-005')
  await ui.press({ key: 'task-T-005' })
  expect((await texts(ui)).join('\n')).toContain('tests left')
  await ui.unmount()
})

test('where the surface cannot copy, a toast gives the path', async ($, on) => {
  host(on, [{ ...task('T-005', 'todo'), notes: [{ at: '', by: 'claude 1', text: 'HANDOFF: half done', where: WHERE }] }])
  on('ui.copy', () => ({ value: { isCopied: false, reason: 'remote' } }))
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => {
    toasts.push(e.text ?? e.message ?? String(e))
    return { value: undefined }
  })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  await ui.press({ key: 'task-T-005' })
  await ui.press({ key: 'copy-T-005' })
  expect(toasts.some(t => t.includes("couldn't copy; the worktree is /Users/me/code/app-login"))).toBe(true)
  expect(await texts(ui)).toContain('/Users/me/code/app-login')
  await ui.unmount()
})

test('when the board cannot be read, the pane says so in red, until it can again', async ($, on) => {
  const broken = { now: false }
  host(on, [task('T-001', 'todo')], { broken })
  await $.session.start(START)
  broken.now = true
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  let ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const heading = await ui.find({ type: 'Text', text: 'board not updating' })
  expect(heading?.props.color).toBe('error')
  expect((await ui.find({ type: 'Text', text: 'cannot read .modboard/board.json' }))?.props.color).toBe('error')
  // The tasks it last read are still there below it.
  expect(await texts(ui)).toContain('modBOARD')
  await ui.unmount()
  broken.now = false
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await texts(ui)).some((t: string) => t.startsWith('board not updating'))).toBe(false)
})

test('the band says first how many things need you, then what is ready and in progress', QUIET, async ($, on) => {
  // One stopped partway, one worked on, one to claim, and one that can't start yet.
  host(on, [handedOff('T-005', 'frontend'), task('T-001', 'claimed', 'codex'), task('T-002', 'todo'), { ...task('T-003', 'todo'), after: ['T-001'], waitingOn: ['T-001'] }])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(ui)).toEqual(['● 1 needs you', ' · ', '1 ready', ' · ', '1 in progress'])
  // In progress is green; what needs you is yellow.
  expect((await ui.find({ type: 'Text', text: '1 in progress' }))?.props.color).toBe('success')
  expect((await ui.find({ type: 'Text', text: '● 1 needs you' }))?.props.color).toBe('warning')
})

test('the band counts all that is left partway', QUIET, async ($, on) => {
  host(on, ['T-005', 'T-008', 'T-009', 'T-010'].map(id => handedOff(id, 'claude 1')))
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(ui)).toEqual(['● 4 need you'])
})

test('an idle claim does not need you on the band; the pane shows it', QUIET, async ($, on) => {
  host(on, [handedOff('T-005', 'claude 1'), { ...task('T-006', 'claimed', 'codex'), claim: { owner: 'codex', since: '', expiresAt: inMinutes(2) } }])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(ui)).toEqual(['● 1 needs you', ' · ', '1 in progress'])
})

test('the band stays out of the way when nothing is waiting or in progress', QUIET, async ($, on) => {
  host(on, [task('T-001', 'done')])
  // Stands for Claude Code's own band beneath the mod.
  on('ui.render', { component: 'AbovePrompt' } as any, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine's own</Text>
  })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(ui)).toEqual(["engine's own"])
})

test('with the blocks it comes with, the band shows on an empty board too: edit and modBOARD are the way in', { options: {} } as any, async ($, on) => {
  host(on, [])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  const shown = await texts(ui)
  expect(shown).toContain('edit')
  expect(shown).toContain('modBOARD')
})

test('/board browser opens the board in the browser, through the CLI', { options: {} } as any, async ($, on) => {
  const calls = host(on, [])
  await $.session.start(START)
  const out = await $.command.run({ command: 'board', args: 'browser' } as any)
  expect(out.text).toBe('board: opened http://127.0.0.1:4477/ in your browser')
  expect(calls.filter(argv => argv[2] === 'open' && argv.length === 3).length).toBe(1)
})

test("open in browser on the panel's title opens it once, on an empty board too, and is shorter in a narrow panel", { options: {} } as any, async ($, on) => {
  const calls = host(on, [])
  const said: string[] = []
  on('ui.toast', (_$: any, e: any) => {
    said.push(e.text ?? e.message)
    return { value: undefined }
  })
  await $.session.start(START)
  for (const surface of ['terminal', 'desktop']) {
    const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
    expect((await look(pane, 'open in browser ›')).color).toBe('#4F86B8')
    await pane.unmount()
  }
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await Promise.all([pane.press({ key: 'open-browser' }), pane.press({ key: 'open-browser' })])
  await settle()
  expect(calls.filter(argv => argv[2] === 'open').length).toBe(1)
  expect(said).toEqual(['board: opened http://127.0.0.1:4477/ in your browser'])
  await pane.unmount()
  // Short of room it says less, and the session's name goes before it does.
  for (const [columns, says, named] of [[40, 'open in browser ›', true], [39, 'browser ›', true], [32, 'browser ›', true], [31, 'browser ›', false], [21, 'browser ›', false]] as const) {
    const narrow = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: columns } } as any)
    const shown = await texts(narrow)
    expect([columns, shown[0], shown.includes('claude 1'), shown.filter(t => t.endsWith('browser ›'))]).toEqual([columns, 'modBOARD', named, [says]])
    await narrow.unmount()
  }
})

// The desktop app's own browser, as its tools answer: the tabs open in it, and
// what was asked of it. `fails` names the tools that refuse.
const app = (on: On, { tabs = [], fails = [], shows = 'ok', layout = '' }: { tabs?: [string, string][]; fails?: string[]; shows?: string; layout?: string } = {}) => {
  const asked: any[] = []
  on('clock.sleep', () => new Promise(() => {}) as any)
  for (const tool of ['mcp__Claude_Browser__tabs_context', 'mcp__Claude_Browser__tabs_select', 'mcp__Claude_Browser__preview_start', 'mcp__ccd_view__show_pane', 'mcp__ccd_view__get_layout'])
    on('tool.call', { tool } as any, (_$: any, e: any) => {
      const name = tool.split('__').at(-1)!
      if (fails.includes(name)) return { deny: 'no' } as any
      if (name === 'get_layout') return { result: layout, text: layout } as any
      asked.push([name, e.url ?? e.tabId ?? e.pane].filter(Boolean))
      const text = name === 'tabs_context' ? JSON.stringify({ browserOpen: true, tabs: tabs.map(([tabId, origin]) => ({ tabId, origin, isActive: false })) }, null, 2) + '\nThe Browser pane is currently hidden.' : name === 'show_pane' ? shows : 'ok'
      return { result: text, text } as any
    })
  return asked
}
const pressBrowser = async ($: any, on: On, surface: string, page?: string) => {
  const calls = host(on, [], { page })
  const said: string[] = []
  on('ui.toast', (_$: any, e: any) => {
    said.push(e.text ?? e.message)
    return { value: undefined }
  })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
  await pane.press({ key: 'open-browser' })
  await settle()
  await settle()
  return { own: calls.filter(argv => argv[2] === 'open' && argv.length === 3).length, said }
}
const OWN = 'board: opened http://127.0.0.1:4477/ in your browser'
const BEHIND = 'board: opened; it is in the modBOARD tab beside this one'

test("in the desktop app the page opens in the app's own browser, not the person's", { options: {} } as any, async ($, on) => {
  const asked = app(on, { tabs: [['a', 'https://example.com']] })
  // The tab in front says it; no notice is left under the pointer.
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 0, said: [] })
  expect(asked).toEqual([['tabs_context'], ['preview_start', 'http://127.0.0.1:4477/'], ['show_pane', 'preview']])
})

test('where its tab cannot come forward, a notice says where the page is', { options: {} } as any, async ($, on) => {
  app(on, { fails: ['show_pane'] })
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 0, said: [BEHIND] })
})

test('where the app leaves its tab behind the panel, a notice says so', { options: {} } as any, async ($, on) => {
  app(on, { layout: '{"tabs":[{"pane":"preview","shown":false,"tab_id":"a"},{"pane":"other","shown":true}]}' })
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 0, said: [BEHIND] })
})

test('the app saying it opened behind is enough for the notice', { options: {} } as any, async ($, on) => {
  app(on, { shows: 'Opened as a tab behind the one in use.' })
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 0, said: [BEHIND] })
})

test('its tab in front leaves no notice', { options: {} } as any, async ($, on) => {
  app(on, { layout: '{"tabs":[{"pane":"preview","shown":false,"tab_id":"a"},{"pane":"preview","shown":true,"tab_id":"b"},{"pane":"other","shown":false}]}' })
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 0, said: [] })
})

test('pressed again, the tab that has the board comes forward; no second one opens', { options: {} } as any, async ($, on) => {
  const asked = app(on, { tabs: [['a', 'http://127.0.0.1:44771'], ['b', 'http://127.0.0.1:4477']] })
  expect((await pressBrowser($, on, 'desktop')).own).toBe(0)
  expect(asked).toEqual([['tabs_context'], ['tabs_select', 'b'], ['show_pane', 'preview']])
})

test("in a terminal the person's own browser opens, and the app's is never asked", { options: {} } as any, async ($, on) => {
  const asked = app(on)
  expect(await pressBrowser($, on, 'terminal')).toEqual({ own: 1, said: [OWN] })
  expect(asked).toEqual([])
})

test("where the app's browser refuses, the person's own browser opens", { options: {} } as any, async ($, on) => {
  app(on, { fails: ['tabs_context', 'preview_start'] })
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 1, said: [OWN] })
})

test("where the app has no browser tools, the person's own browser opens", { options: {} } as any, async ($, on) => {
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 1, said: [OWN] })
})

test("where the app's browser never answers, the person's own browser opens", { options: {} } as any, async ($, on) => {
  on('clock.sleep', () => ({ value: undefined }))
  for (const tool of ['mcp__Claude_Browser__tabs_context', 'mcp__Claude_Browser__preview_start']) on('tool.call', { tool } as any, () => new Promise(() => {}) as any)
  expect(await pressBrowser($, on, 'desktop')).toEqual({ own: 1, said: [OWN] })
})

test("the app's browser is given this machine's page and no other address", { options: {} } as any, async ($, on) => {
  const asked = app(on)
  expect((await pressBrowser($, on, 'desktop', 'http://127.0.0.1:4477@evil.example/')).own).toBe(1)
  expect(asked).toEqual([])
})

test('with Tasks hidden the panel keeps its title, first, and the way to the browser', { options: { pane: 'agents' } } as any, async ($, on) => {
  const calls = host(on, [])
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = await texts(pane)
  expect(shown.slice(0, 4)).toEqual(['modBOARD', ' · ', 'claude 1', 'open in browser ›'])
  expect(shown.filter(t => t === 'modBOARD').length).toBe(1)
  await pane.press({ key: 'open-browser' })
  await settle()
  expect(calls.filter(argv => argv[2] === 'open').length).toBe(1)
})

test('a session takes the name it was started with', async ($, on) => {
  const calls = host(on, [], { agent: 'frontend' })
  await $.session.start(START)
  await $.tool.call({ tool: 'mcp__modboard__board_claim', id: 'T-001' } as any)
  expect(calls.find(argv => argv.includes('claim'))?.slice(-4)).toEqual(['claim', 'T-001', '--as', 'frontend'])
})

test('a name another live session holds falls back to the next free one', async ($, on) => {
  const calls = host(on, [], { agent: 'frontend', taken: ['frontend'] })
  await $.session.start(START)
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  expect(calls.find(argv => argv.includes('list'))?.slice(-2)).toEqual(['--as', 'frontend-2'])
})

test('with no name asked for, the board names the session by what it runs and when it joined', async ($, on) => {
  const calls = host(on, [])
  await $.session.start(START)
  expect(calls.find(argv => argv[2] === 'join')?.slice(2)).toEqual(['join', 'claude', '--session', 'aaaa1111-2222-3333-4444-555566667777', '--json'])
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  expect(calls.find(argv => argv.includes('list'))?.slice(-2)).toEqual(['--as', 'claude 1'])
})

test('board_done passes the verification note through', async ($, on) => {
  const calls = host(on, [task('T-001', 'claimed', 'claude 1')])
  await $.session.start(START)
  await $.tool.call({ tool: 'mcp__modboard__board_done', id: 'T-001', note: 'ran it, saw hello' } as any)
  expect(calls.find(argv => argv.includes('done'))?.slice(-5)).toEqual(['done', 'T-001', '--note=ran it, saw hello', '--as', 'claude 1'])
})

test('ending the session releases what it holds and gives up its name', async ($, on) => {
  const calls = host(on, [], { agent: 'frontend' })
  on('session.end', () => ({ sessionId: 'aaaa1111-2222-3333-4444-555566667777' }))
  await $.session.start(START)
  await $.session.end({ reason: 'logout' } as any)
  expect(calls.find(argv => argv.includes('release-all'))?.slice(-5)).toEqual([
    'release-all',
    '--session',
    'aaaa1111-2222-3333-4444-555566667777',
    '--as',
    'frontend',
  ])
})

const measure = (percentUsed: number) => ({
  context: { window: 200000, percent: 41.6 },
  rateLimits: [
    { kind: 'five_hour', percentUsed, resetsAt: '2026-10-12T12:00:00' },
    { kind: 'seven_day', percentUsed: 20, resetsAt: '2026-10-15T12:00:00' },
  ],
  cost: { usd: 1.234 },
  changed: ['context', 'rateLimits', 'cost'],
})

test('usage shows in the pane with resets, and in the band only past half', QUIET, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)

  await $.session.measure(measure(31) as any)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await openLimits(pane)
  const inPane = await texts(pane)
  // A bar, then when it resets.
  expect(inPane).toEqual(expect.arrayContaining(['5-hour', '▓▓▓', '▓▓▓▓▓▓▓', '31%', 'resets 12:00']))
  // The weekly window shows too, as Claude's own usage menu has it.
  expect(inPane).toEqual(expect.arrayContaining(['Weekly', 'resets in 3d']))
  let band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await texts(band)).some((t: string) => t.endsWith('limit'))).toBe(false)
  await band.unmount()

  await $.session.measure(measure(72.4) as any)
  band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(expect.arrayContaining(['5-hour limit', '▓▓▓▓▓▓▓', '░░░', '  72%']))
})

const atContext = (percent: number) => ({ ...measure(10), context: { window: 200000, percent }, changed: ['context'] })

test('the compact button shows the context as a bar like the 5-hour limit, and compacts when pressed', { options: { pane: 'compact' } } as any, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  for (const [percent, used, color] of [[5, '▓', undefined], [30, '▓▓▓', undefined], [55, '▓▓▓▓▓▓', undefined], [75, '▓▓▓▓▓▓▓▓', 'warning'], [95, '▓▓▓▓▓▓▓▓▓▓', 'error']] as const) {
    await $.session.measure(atContext(percent) as any)
    const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
    await openLimits(pane)
    expect(await texts(pane)).toEqual(expect.arrayContaining(['Context', used, `${percent}%`]))
    expect((await pane.find({ type: 'Text', text: used }))?.props.color).toBe(color)
    await pane.unmount()
  }
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await exactly(pane, 'compact'))?.color).toBe('#4F86B8')
  await pane.press({ key: 'compact' })
  expect(calls).toContainEqual(['/compact'])
})

// Limits starts as one line; opened, its bars show.
const openLimits = async (ui: any) => {
  if (((await label(ui, 'group-limits')) as string).startsWith('▸')) await ui.press({ key: 'group-limits' })
}

test('the pane offers compact before the context is known, with an empty bar', async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')])
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await openLimits(pane)
  expect(await texts(pane)).toEqual(expect.arrayContaining(['Context', '▓▓▓▓▓▓▓▓▓▓', '–']))
  await pane.press({ key: 'compact' })
  expect(calls).toContainEqual(['/compact'])
})

test('before the first reply, the context bar shows Claude Code\'s own estimate', async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.usage', () => ({
    value: { startedAt: NOW, context: { window: 200000, breakdown: { percentage: 18 } }, rateLimits: [] },
  }))
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await openLimits(pane)
  expect(await texts(pane)).toEqual(expect.arrayContaining(['Context', '▓▓', '▓▓▓▓▓▓▓▓', '18%']))
})

test('the band offers compact from the first reading of the context', { options: { band: 'compact' } } as any, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  // Before Claude Code has measured anything, there is nothing to show.
  let band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await band.find({ key: 'compact' })).toBeUndefined()
  await band.unmount()
  await $.session.measure(atContext(12) as any)
  band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  // The whole part is the button: the bar, its percent, and the word.
  expect((await band.find({ key: 'compact' }))?.props.label).toBe('context ▓░░░░░░░░░  12% compact')
  await band.unmount()
  await $.session.measure(atContext(72) as any)
  band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'compact' }))?.props.label).toBe('context ▓▓▓▓▓▓▓░░░  72% compact')
  await band.press({ key: 'compact' })
  expect(calls).toContainEqual(['/compact'])
})

test('usage is plain with room, yellow from 70%, red from 90%', QUIET, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  for (const [percent, color] of [[64, undefined], [72, 'warning'], [93, 'error']] as const) {
    await $.session.measure(measure(percent) as any)
    const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
    expect((await band.find({ type: 'Text', text: /^▓+$/ }))?.props.color).toBe(color)
    expect((await band.find({ type: 'Text', text: /^░+$/ }))?.props.dimColor).toBe(true)
    // Plain means dim: nothing to act on yet.
    expect((await band.find({ type: 'Text', text: `  ${percent}%` }))?.props.dimColor).toBe(!color)
    await band.unmount()
  }
})

test('the band and pane settings pick blocks and their order', { options: { band: 'clock', pane: 'clock,work,context' } } as any, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure(measure(72) as any)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['09:41'])
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await openLimits(pane)
  // Under the panel's own title and "All clear": the clock, then Tasks.
  const shown = await under(pane)
  expect(shown.filter(t => ['✓ ', '09:41', '▾ Tasks'].includes(t))).toEqual(['✓ ', '09:41', '▾ Tasks'])
  expect(shown.at(-1)).toBe('context 42% full · cost $1.23')
})

const TASKFILE: TaskFile = {
  file: 'task.md',
  items: [
    { text: 'Write the parser', done: false, section: 'Sprint', depth: 0, priority: null },
    { text: 'Sketch the pane', done: true, section: 'Sprint', depth: 0, priority: null },
    { text: 'Ship it', done: false, section: 'Later', depth: 0, priority: null },
  ],
}

const BOARD_ONLY = { options: { pane: 'work,todo' } } as any
const BOARD_ONLY_BARS = { options: { pane: 'work,todo,compact,usage' } } as any

test('the task.md button says what is left, and shows only that when pressed', BOARD_ONLY, async ($, on) => {
  host(on, [task('T-001', 'todo')], { taskfile: TASKFILE })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await heading(ui)).toBe('▸ From task.md · 2 open')
  // Only the name is the button; the count is grey text beside it.
  expect((await ui.find({ type: 'Text', text: '▸ From task.md' }))?.props.bold).toBe(true)
  expect(await label(ui, 'taskfile')).toBe('▸ From task.md')
  expect((await ui.find({ type: 'Text', text: ' · 2 open' }))?.props.dimColor).toBe(true)
  expect(await texts(ui)).not.toContain('Write the parser')
  await ui.press({ key: 'taskfile' })
  expect(await heading(ui)).toBe('▾ From task.md · 2 open')
  const shown = await texts(ui)
  // The heading says which file it read, so nothing under the list does.
  expect(shown.some((t: string) => t.startsWith('from '))).toBe(false)
  expect(shown.indexOf('Sprint')).toBeLessThan(shown.indexOf('Write the parser'))
  expect(shown.indexOf('Write the parser')).toBeLessThan(shown.indexOf('Later'))
  expect(shown.indexOf('Later')).toBeLessThan(shown.indexOf('Ship it'))
  // Done is the file's business, not the pane's.
  expect(shown).not.toContain('Sketch the pane')
  // The board's own tasks stay where they were, above it.
  expect(shown.indexOf('title of T-001')).toBeLessThan(shown.indexOf('Sprint'))
  await ui.press({ key: 'taskfile' })
  expect(await texts(ui)).not.toContain('Write the parser')
})

test('a long task.md shows every open item when open, with no count of the rest', BOARD_ONLY, async ($, on) => {
  const items = Array.from({ length: 20 }, (_, n) => ({ text: `item ${n + 1}`, done: n % 4 === 3, section: n < 10 ? 'Sprint' : 'Later', depth: 0, priority: null }))
  host(on, [], { taskfile: { file: 'task.md', items } })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await heading(ui)).toBe('▸ From task.md · 15 open')
  await ui.press({ key: 'taskfile' })
  const shown = (await texts(ui)).filter((t: string) => t.startsWith('item '))
  expect(shown).toHaveLength(15)
  expect((await texts(ui)).some((t: string) => / more$/.test(t))).toBe(false)
})

test('all shows every open item in a file with priorities, with no count of the rest', BOARD_ONLY, async ($, on) => {
  const items = Array.from({ length: 12 }, (_, n) => ({ text: `item ${n + 1}`, done: false, section: '', depth: 0, priority: n < 6 ? 0 : 1 }))
  host(on, [], { taskfile: { file: 'TASKS.md', items } })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'taskfile' })
  await ui.press({ key: 'tier' })
  await ui.press({ key: 'tier' })
  expect(await label(ui, 'tier')).toBe('all')
  const shown = await texts(ui)
  expect(shown.filter((t: string) => t.startsWith('item '))).toHaveLength(12)
  expect(shown.some((t: string) => / more$/.test(t))).toBe(false)
})

test('a press on the task file reads it again, so what was just added shows', BOARD_ONLY, async ($, on) => {
  const file = { file: 'TASKS.md', items: [{ text: 'first', done: false, section: '', depth: 0, priority: 0 }] }
  host(on, [], { taskfile: file })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  file.items.push({ text: 'added later', done: false, section: '', depth: 0, priority: 0 })
  await ui.press({ key: 'taskfile' })
  expect(await heading(ui)).toBe('▾ From TASKS.md · 2 open')
  expect(await texts(ui)).toEqual(expect.arrayContaining(['first', 'added later']))
})

test('a task.md item shows its kind in a column before its text, coloured as the Tasks block colours it', BOARD_ONLY, async ($, on) => {
  const items = [
    { text: 'Login loops', done: false, section: '', depth: 0, priority: 0, kind: 'bug' },
    { text: 'Export CSV', done: false, section: '', depth: 0, priority: 0, kind: 'docs' },
    { text: 'No kind here', done: false, section: '', depth: 0, priority: 0, kind: null },
  ]
  host(on, [], { taskfile: { file: 'task.md', items } })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'taskfile' })
  const shown = await texts(ui)
  expect(shown.indexOf('bug')).toBeLessThan(shown.indexOf('Login loops'))
  expect((await exactly(ui, 'bug'))?.color).toBe('#D64545')
  // A kind the board has no colour for is grey.
  expect((await exactly(ui, 'docs'))?.dimColor).toBe(true)
})

test('task.md items in a priority keep the order the file has them in', BOARD_ONLY, async ($, on) => {
  const item = (text: string, kind: string | null) => ({ text, done: false, section: '', depth: 0, priority: 0, kind })
  host(on, [], { taskfile: { file: 'task.md', items: [item('a feature', 'feature'), item('untagged', null), item('a chore', 'chore'), item('a bug', 'bug')] } })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'taskfile' })
  expect((await texts(ui)).filter((t: string) => /^(a |untagged)/.test(t))).toEqual(['a feature', 'untagged', 'a chore', 'a bug'])
})

test('the tag button turns through the tags this priority has, then all tags; the count says how many show', BOARD_ONLY, async ($, on) => {
  const item = (text: string, priority: number, kind: string | null) => ({ text, done: false, section: '', depth: 0, priority, kind })
  host(on, [], { taskfile: { file: 'task.md', items: [item('ship', 0, 'feature'), item('loop', 0, 'bug'), item('blank', 0, 'bug'), item('plain', 0, null), item('readme', 1, 'docs'), item('csv', 1, 'feature'), item('someday', 2, null)] } })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // Closed, no tag button.
  expect(await ui.find({ key: 'kind' })).toBeUndefined()
  await ui.press({ key: 'taskfile' })
  expect(await label(ui, 'kind')).toBe('all tags')
  expect(await heading(ui)).toBe('▾ From task.md · 4 of 7 open')
  const rows = async () => (await texts(ui)).filter((x: string) => /^(ship|loop|blank|plain|readme|csv)$/.test(x))
  await ui.press({ key: 'kind' })
  expect(await label(ui, 'kind')).toBe('bug')
  // In its colour, bold like the priority button.
  const button = await ui.find({ type: 'Text', text: 'bug' })
  expect(button?.props.color).toBe('#D64545')
  expect(button?.props.bold).toBe(true)
  expect(await rows()).toEqual(['loop', 'blank'])
  expect(await heading(ui)).toBe('▾ From task.md · 2 of 7 open')
  await ui.press({ key: 'kind' })
  expect(await label(ui, 'kind')).toBe('feature')
  expect(await rows()).toEqual(['ship'])
  // On to P1: feature is there too, so it stays picked.
  await ui.press({ key: 'tier' })
  expect(await label(ui, 'kind')).toBe('feature')
  expect(await rows()).toEqual(['csv'])
  await ui.press({ key: 'kind' })
  expect(await label(ui, 'kind')).toBe('all tags')
  expect(await rows()).toEqual(['readme', 'csv'])
})

test('start on a task.md item writes the words for Claude; those on the board leave the list for a count of them', BOARD_ONLY, async ($, on) => {
  const item = (text: string, priority: number | null) => ({ text, done: false, section: '', depth: 0, priority })
  const file = { file: 'docs/TASKS.md', items: [item('Fix the signup', 0), item('Ship it', 0), item('Later', 1)] }
  host(on, [{ ...task('T-007', 'claimed', 'codex'), title: 'fix the  Signup' }, { ...task('T-008', 'done'), title: 'Ship it' }], { taskfile: file })
  let box = ''
  on('prompt.read' as any, () => ({ value: { text: box, cursor: 0 } }) as any)
  on('prompt.fill', (_$, e: any) => ((box = e.text), { isFilled: true, text: box, cursor: 0 }) as any)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await heading(ui)).toBe('▸ From docs/TASKS.md · 1 open')
  await ui.press({ key: 'taskfile' })
  expect(await heading(ui)).toBe('▾ From docs/TASKS.md · 1 open')
  // One done there isn't offered again.
  for (const gone of ['todo-start-0', 'todo-start-1']) expect(await ui.find({ key: gone })).toBeUndefined()
  expect((await exactly(ui, '2 on the board · 1 done'))?.dimColor).toBe(true)
  await ui.press({ key: 'todo-start-2' })
  expect(box).toBe('Add to the board and start: Later (from docs/TASKS.md)')
  expect((await exactly(ui, 'start'))?.color).toBe('#4F86B8')
  // All of them there: the heading says so, and only the count is under it.
  file.items.pop()
  await ui.press({ key: 'taskfile' })
  await ui.press({ key: 'taskfile' })
  expect(await texts(ui)).toEqual(expect.arrayContaining(['▾ From docs/TASKS.md', ' · all on the board', '2 on the board · 1 done']))
  expect(await texts(ui)).not.toContain('start')
})

test('six task.md items or fewer show whole, with no filters; a seventh brings them', BOARD_ONLY, async ($, on) => {
  const item = (n: number) => ({ text: `item ${n}`, done: false, section: '', depth: 0, priority: n % 2, kind: 'bug' })
  const file = { file: 'task.md', items: [1, 2, 3, 4, 5, 6].map(item) }
  host(on, [], { taskfile: file })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'taskfile' })
  const shown = async () => (await texts(ui)).filter((t: string) => /^(item|P)/.test(t))
  expect(await shown()).toEqual(['P0', 'item 2', 'P0', 'item 4', 'P0', 'item 6', 'P1', 'item 1', 'P1', 'item 3', 'P1', 'item 5'])
  for (const key of ['tier', 'kind']) expect(await ui.find({ key })).toBeUndefined()
  file.items.push(item(7))
  await ui.press({ key: 'taskfile' })
  await ui.press({ key: 'taskfile' })
  expect([await label(ui, 'tier'), await label(ui, 'kind')]).toEqual(['P0', 'all tags'])
})

test('a task.md with everything checked off says so', async ($, on) => {
  host(on, [], { taskfile: { file: 'task.md', items: [{ text: 'a', done: true, section: '', depth: 0, priority: null }] } })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await heading(ui)).toBe('▸ From task.md · all done')
})

test('start and pick up write the words in the prompt box, after what is typed; where there is no box, a toast says them', async ($, on) => {
  host(on, [{ ...task('T-001', 'todo'), title: 'Add\n export' }, handedOff('T-005', 'claude 2'), { ...task('T-003', 'todo'), after: ['T-001'], waitingOn: ['T-001'] }, task('T-004', 'claimed', 'codex')])
  let box: string | null = ''
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('prompt.read' as any, () => ({ value: { text: box ?? '', cursor: 0 } }) as any)
  on('prompt.fill', (_$, e: any) => {
    if (box === null) return { isFilled: false, refusal: 'no_composer' } as any
    box = e.mode === 'append' ? box + e.text : e.text
    return { isFilled: true, text: box, cursor: box!.length } as any
  })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'group-not-started' })
  await pane.press({ key: 'group-waiting' })
  expect((await exactly(pane, 'start'))?.color).toBe('#4F86B8')
  // Only what can be taken: not one that waits, nor one someone has.
  for (const id of ['T-003', 'T-004']) expect(await pane.find({ key: `take-${id}` })).toBeUndefined()
  await pane.press({ key: 'take-T-001' })
  expect(box).toBe('Start T-001: Add export')
  await pane.press({ key: 'needs-take-T-005' })
  expect(box).toBe('Start T-001: Add export\nPick up T-005: title of T-005')
  // The same one again, from its row: said once.
  await pane.press({ key: 'take-T-005' })
  expect(box).toBe('Start T-001: Add export\nPick up T-005: title of T-005')
  expect(toasts).toEqual([])
  box = null
  await pane.press({ key: 'take-T-005' })
  expect(toasts).toEqual(['Tell Claude: "Pick up T-005: title of T-005"'])
})

test('a task in progress says how long; an idle one says that instead', async ($, on) => {
  const since = new Date(NOW - 12 * 60_000).toISOString()
  host(on, [
    { ...task('T-001', 'claimed', 'claude 4'), claim: { owner: 'claude 4', since, expiresAt: inMinutes(14) } },
    { ...task('T-002', 'claimed', 'codex 1'), claim: { owner: 'codex 1', since, expiresAt: inMinutes(3) } },
  ])
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown.filter(t => t === ' · 12 m')).toHaveLength(1)
  expect(shown[shown.indexOf(' · 12 m') - 1]).toBe('claude 4')
  expect(shown).toContain('codex 1 · idle')
})

test('opened, Done lists what is finished, the latest first, with who finished it', async ($, on) => {
  const finished = (id: string, by: string, at: string): Task => ({ ...task(id, 'done'), notes: [{ at, by, text: 'VERIFIED: ran it' }] })
  host(on, [finished('T-001', 'codex 1', '2026-11-19T10:00'), finished('T-002', 'human', '2026-11-19T12:00')])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'group-done' })
  expect(await label(ui, 'group-done')).toBe('▾ Done')
  const shown = await texts(ui)
  expect(shown.indexOf('title of T-002')).toBeLessThan(shown.indexOf('title of T-001'))
  expect(shown).toContain('you')
  expect(shown).toContain('codex 1')
})

test('opened, a long backlog shows every task, with no count of the rest', async ($, on) => {
  const backlog = Array.from({ length: 12 }, (_, n) => task(`T-${String(n + 10).padStart(3, '0')}`, 'todo'))
  const working = Array.from({ length: 10 }, (_, n) => task(`T-${String(n + 30).padStart(3, '0')}`, 'claimed', 'codex'))
  host(on, [...backlog, ...working])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'group-not-started' })
  const shown = await texts(ui)
  expect(shown.filter((t: string) => /^title of T-03/.test(t))).toHaveLength(10)
  expect(shown.filter((t: string) => /^title of T-0[12]/.test(t))).toHaveLength(12)
  expect(shown.some((t: string) => / more$/.test(t))).toBe(false)
  // The state is in the heading, not a mark on every row.
  expect(shown.some((t: string) => t === '◐' || t === '○')).toBe(false)
})

const ITEM = (text: string, priority: number | null, done = false) => ({ text, done, section: 'x', depth: 0, priority })
const RANKED: TaskFile = {
  file: 'docs/TASKS.md',
  items: [ITEM('later one', 2), ITEM('urgent one', 0), ITEM('no priority', null), ITEM('next one', 1), ITEM('urgent two', 0), ITEM('next two', 1), ITEM('later two', 2), ITEM('urgent done', 0, true)],
}
// The list's rows: what comes after the heading, so the button's own "P0" is not one.
const work = async (ui: any) => {
  const all: string[] = await texts(ui)
  // The rows start after the heading's count and tier button.
  return all.slice(all.findIndex(t => t.startsWith('▾ From ')) + 3).filter(t => /one|two|priority|^P\d$|^–?$/.test(t))
}

test('the list starts on the most urgent tier and shows only its work', BOARD_ONLY, async ($, on) => {
  host(on, [], { taskfile: RANKED })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // Folded, it says how much of it is the most urgent.
  expect(await heading(ui)).toBe('▸ From docs/TASKS.md · 7 open · 2 P0')
  expect(await ui.find({ key: 'tier' })).toBeUndefined()
  await ui.press({ key: 'taskfile' })
  expect(await label(ui, 'tier')).toBe('P0')
  // The button says P0, so no row does.
  expect(await work(ui)).toEqual(['urgent one', 'urgent two'])
  // With priorities, the headings step aside.
  expect(await texts(ui)).not.toContain('x')
})

test('the priority button turns through each tier the file has, then all, then round again', BOARD_ONLY, async ($, on) => {
  host(on, [], { taskfile: RANKED })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await ui.press({ key: 'taskfile' })
  expect(await heading(ui)).toBe('▾ From docs/TASKS.md · 2 of 7 open')
  await ui.press({ key: 'tier' })
  expect(await label(ui, 'tier')).toBe('P1')
  expect(await work(ui)).toEqual(['next one', 'next two'])
  await ui.press({ key: 'tier' })
  expect(await label(ui, 'tier')).toBe('P2')
  expect(await work(ui)).toEqual(['later one', 'later two'])
  await ui.press({ key: 'tier' })
  expect(await label(ui, 'tier')).toBe('all')
  expect(await heading(ui)).toBe('▾ From docs/TASKS.md · 7 open')
  // All: most urgent first, every row with its priority; none last, with a dash.
  expect(await work(ui)).toEqual(['P0', 'urgent one', 'P0', 'urgent two', 'P1', 'next one', 'P1', 'next two', 'P2', 'later one', 'P2', 'later two', '–', 'no priority'])
  await ui.press({ key: 'tier' })
  expect(await label(ui, 'tier')).toBe('P0')
})

test('a task file without priorities has no priority button', async ($, on) => {
  host(on, [], { taskfile: TASKFILE })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await ui.find({ key: 'tier' })).toBeUndefined()
})

test('the names work and todo had before, tasks and taskfile, still show them', { options: { pane: 'tasks,taskfile' } } as any, async ($, on) => {
  host(on, [task('T-001', 'todo')], { taskfile: TASKFILE })
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await label(ui, 'taskfile')).toBe('▸ From task.md')
  expect((await texts(ui)).some(t => t.includes('Ready'))).toBe(true)
})

test('with no task.md the pane shows no button for it', async ($, on) => {
  host(on, [task('T-001', 'todo')])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await ui.find({ key: 'taskfile' })).toBeUndefined()
})

test('task.md is never read when no shown block uses it', { options: { pane: 'work' } } as any, async ($, on) => {
  const calls = host(on, [], { taskfile: TASKFILE })
  await $.session.start(START)
  expect(calls.some(argv => argv[2] === 'taskfile')).toBe(false)
})

test('an empty board has one thing to do: the first task, in words to say', async ($, on) => {
  host(on, [])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(ui)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['Give your agents their first task.', 'Tell Claude:', '"add a task: build the login page"']))
  // No totals of nothing, and nothing is said to be clear.
  expect(shown.some(t => /in progress|All clear/.test(t))).toBe(false)
})

test('until an agent has worked, the panel has the words that put one to work, and a press writes them', async ($, on) => {
  const words = '"take the next task on the board and do it"'
  const show = async (tasks: any[]) => {
    host(on, tasks)
    await $.session.start(START)
    return $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  }
  let box = ''
  on('prompt.read' as any, () => ({ value: { text: box, cursor: 0 } }) as any)
  on('prompt.fill', (_$, e: any) => ((box = e.text), { isFilled: true }) as any)
  const ui = await show([task('T-001', 'todo')])
  expect((await texts(ui)) as string[]).toEqual(expect.arrayContaining(['▸ Ready', 'Tell Claude:', words]))
  await ui.press({ key: 'tell' })
  expect(box).toBe('take the next task on the board and do it')
})

for (const [why, tasks] of [
  ['an agent holds a task', [task('T-001', 'todo'), task('T-002', 'claimed', 'codex')]],
  ['nothing is ready', [task('T-001', 'claimed', 'human')]],
] as const)
  test(`how to put an agent to work is not said when ${why}`, async ($, on) => {
    host(on, [...tasks])
    await $.session.start(START)
    const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
    expect((await texts(ui)) as string[]).not.toContain('Tell Claude:')
  })

test('one task reads as one task', QUIET, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(ui)).toEqual(['1 ready'])
})

test('the model block shows the model and switches to the next one when pressed', FULL, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')])
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'model' }))?.props.label).toBe('Sonnet 5.5')
  await band.press({ key: 'model' })
  expect(calls).toContainEqual(['/model', 'haiku'])
  expect((await band.find({ key: 'model' }))?.props.label).toBe('Haiku 5.5')
  await band.press({ key: 'model' })
  expect(calls).toContainEqual(['/model', 'opus'])
})

test('the effort block shows the level and steps to the next when pressed', FULL, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')], { effort: 'medium' })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'effort' }))?.props.label).toBe('medium')
  await band.press({ key: 'effort' })
  expect(calls).toContainEqual(['/effort', 'high'])
  expect((await band.find({ key: 'effort' }))?.props.label).toBe('high')
})

test('effort shows the saved level before the session has sent anything', FULL, async ($, on) => {
  host(on, [task('T-001', 'todo')], { effort: 'low' })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'effort' }))?.props.label).toBe('low')
})

test("the model's own saved effort wins over the general one", FULL, async ($, on) => {
  host(on, [task('T-001', 'todo')], { effort: 'medium', modelEffort: 'low' })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'effort' }))?.props.label).toBe('low')
})

test('CLAUDE_CODE_EFFORT_LEVEL overrides the saved level', FULL, async ($, on) => {
  host(on, [task('T-001', 'todo')], { effort: 'low', envEffort: 'high' })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'effort' }))?.props.label).toBe('high')
})

test('the models and efforts settings choose what the blocks step through', { options: { band: 'summary,usage,model,effort', models: 'sonnet,fable', efforts: 'low,max' } } as any, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')], { effort: 'max' })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'model' })
  await band.press({ key: 'effort' })
  expect(calls).toContainEqual(['/model', 'fable'])
  expect(calls).toContainEqual(['/effort', 'low'])
})

test('effort steps through every level in order and wraps from the highest to the lowest', FULL, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')], { effort: 'medium' })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  const seen: string[] = []
  for (let i = 0; i < 5; i++) {
    await band.press({ key: 'effort' })
    seen.push(String((await band.find({ key: 'effort' }))?.props.label))
  }
  // "xhigh" contains "high": it must still step on to "max", not back to itself.
  expect(seen).toEqual(['high', 'xhigh', 'max', 'low', 'medium'])
  expect(calls.filter(c => c[0] === '/effort').map(c => c[1])).toEqual(['high', 'xhigh', 'max', 'low', 'medium'])
})

// The band at a given width: what it shows, and how wide that is.
async function bandAt($: any, columns: number) {
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns } } as any)
  const shown: string[] = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text)
  await ui.unmount()
  return shown
}

test('the band defaults to the tasks, then edit and modBOARD; the model and effort are off, and usage and context stay in the pane', async ($, on) => {
  host(on, [task('T-001', 'todo')], { effort: 'low' })
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure({ ...measure(64), context: { window: 200000, percent: 72 } } as any)
  const shown = await bandAt($, 140)
  expect(shown).toEqual(['1 ready', 'edit', 'modBOARD'])
})


test('what needs you on the band opens the pane, which lists it first; pressed again it closes it', QUIET, async ($, on) => {
  host(on, [handedOff('T-005', 'claude 1')])
  const opened: any[] = []
  on('ui.open', (_$, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  const closed: string[] = []
  on('ui.close', (_$, e: any) => {
    closed.push(e.id)
    return { value: undefined }
  })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await band.find({ key: 'needs-you' }))?.props.plain).toBe(true)
  await band.press({ key: 'needs-you' })
  expect(opened).toHaveLength(1)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown).toContain('Needs you')
  expect(shown.indexOf('Needs you')).toBeLessThan(shown.indexOf('▾ Tasks'))
  await band.press({ key: 'needs-you' })
  expect(closed).toEqual(['modboard'])
})

test('modBOARD on the band opens the board pane', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  const opened: any[] = []
  on('ui.open', (_$, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  const closed: string[] = []
  on('ui.close', (_$, e: any) => {
    closed.push(e.id)
    return { value: undefined }
  })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toContain('modBOARD')
  // No brackets: a word, like the model's.
  expect((await band.find({ key: 'board' }))?.props.plain).toBe(true)
  await band.press({ key: 'board' })
  expect(opened.map(e => e.id)).toEqual(['modboard'])
  // Pressed again while the board is open, it closes it; then opens it again.
  await band.press({ key: 'board' })
  expect(closed).toEqual(['modboard'])
  await band.press({ key: 'board' })
  expect(opened.map(e => e.id)).toEqual(['modboard', 'modboard'])
})

test('modBOARD sits last but outlasts model and effort on a short line', { options: { band: 'summary,model,effort,board' } } as any, async ($, on) => {
  host(on, [task('T-001', 'todo')], { effort: 'low' })
  await $.session.start(START)
  expect((await bandAt($, 120)).at(-1)).toBe('modBOARD')
  const short = await bandAt($, 34)
  expect(short).toContain('modBOARD')
  expect(short).not.toContain('low')
})

test('the band never wraps: it narrows its parts, then leaves the last ones out', FULL, async ($, on) => {
  host(on, [task('T-001', 'todo'), task('T-002', 'todo')], { effort: 'low' })
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure(measure(64) as any)

  const wide = await bandAt($, 124)
  expect(wide).toEqual(expect.arrayContaining(['2 ready', '5-hour limit', 'Sonnet 5.5', 'low']))

  const medium = await bandAt($, 64)
  expect(medium).toEqual(expect.arrayContaining(['2 ready', 'Sonnet 5.5', 'low']))
  expect(medium).not.toContain('model ')
  expect(medium).not.toContain('effort ')

  const narrow = await bandAt($, 38)
  expect(narrow).toContain('2 ready')
  expect(narrow).toContain('5h')
  expect(narrow).not.toContain('5-hour limit')
  expect(narrow).not.toContain('Sonnet 5.5')

  const tiny = await bandAt($, 20)
  expect(tiny).toEqual(['2 ready'])
})

// blocks is the only way to the list of blocks, and the model and effort are
// in Claude Code's own header too: on a short line they go first.
test('on a short line the model and effort go before blocks and modBOARD', { options: { band: 'summary,model,effort,board' } } as any, async ($, on) => {
  host(on, [handedOff('T-005', 'frontend'), task('T-001', 'claimed', 'codex'), task('T-002', 'todo')], { effort: 'low' })
  await $.session.start(START)
  const short = await bandAt($, 62)
  expect(short).toEqual(expect.arrayContaining(['edit', 'modBOARD']))
  expect(short).not.toContain('Sonnet 5.5')
})

test('when the line is short, the alert outlasts the counts', async ($, on) => {
  host(on, [handedOff('T-005', 'frontend'), task('T-002', 'todo')])
  await $.session.start(START)
  expect(await bandAt($, 28)).toEqual(['● 1 needs you', ' · ', '1 ready'])
  expect(await bandAt($, 18)).toEqual(['● 1 needs you'])
})

test('at every width, what the band draws fits the line', FULL, async ($, on) => {
  host(on, [handedOff('T-005', 'frontend'), task('T-001', 'claimed', 'codex')], { effort: 'xhigh' })
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  on('ui.render', { component: 'AbovePrompt' } as any, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{''}</Text>
  })
  await $.session.start(START)
  await $.session.measure(measure(93) as any)
  for (const columns of [140, 100, 80, 60, 40, 30, 20, 12]) {
    const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns } } as any)
    const tree: any = await ui.drawn()
    await ui.unmount()
    // The host stacks each plugin's band; measure modboard's alone. Its
    // parts sit 3 apart, and the texts inside one part sit together.
    const row = (tree.children ?? []).find((c: any) => c.part?.plugin === 'modboard')
    const parts = row?.children ?? []
    const textOf = (n: any): string => (typeof n === 'string' ? n : (n?.children ?? []).map(textOf).join(''))
    const width = parts.map(textOf).join('').length + (parts.length > 1 ? 3 * (parts.length - 1) : 0)
    // Clear of Claude Code's own [-] control at the right end.
    expect({ columns, width: width <= columns - 4 }).toEqual({ columns, width: true })
  }
})

test('a command block shows its first line in the band and the pane; a failing one shows nothing', {
  options: { blocks: '{"ci": "echo passing", "broken": "false"}', band: 'summary,ci,broken', pane: 'work,ci,broken' },
} as any, async ($, on) => {
  const calls = host(on, [task('T-001', 'todo')])
  await $.session.start(START)
  expect(calls).toContainEqual(['sh', '-c', 'echo passing'])
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['1 ready', 'ci passing'])
  await band.unmount()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = await texts(pane)
  expect(shown).toEqual(expect.arrayContaining(['ci', 'passing']))
  expect(shown).not.toContain('broken')
})

test('the blocks setting refuses what it cannot use, by name, and never runs it', {
  options: { blocks: '{"tasks": "echo hijack", "todo": "echo hijack", "Bad Name": "echo x", "ok": "echo fine"}', band: 'summary,ok' },
} as any, async ($, on) => {
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => {
    toasts.push(String(e.message ?? e.text ?? e))
    return { value: undefined }
  })
  const calls = host(on, [task('T-001', 'todo')])
  await $.session.start(START)
  expect(toasts.some(t => t.includes('"tasks" is a built-in block'))).toBe(true)
  expect(toasts.some(t => t.includes('"todo" is a built-in block'))).toBe(true)
  expect(toasts.some(t => t.includes('"Bad Name"'))).toBe(true)
  expect(calls).not.toContainEqual(['sh', '-c', 'echo hijack'])
  expect(calls).toContainEqual(['sh', '-c', 'echo fine'])
})

// The desktop draws a blank row as half a line, so there it takes two.
for (const [surface, rows] of [['terminal', 1], ['desktop', 2]] as const)
  test(`folded sections sit together as a list, and one blank line parts an open one, with no rule: ${surface}`, BOARD_ONLY_BARS, async ($, on) => {
    host(on, [task('T-001', 'todo')], { taskfile: TASKFILE })
    await $.session.start(START)
    const ui = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
    const shown = (await texts(ui)) as string[]
    expect(shown.filter(t => /─/.test(t))).toEqual([])
    expect(shown.filter(t => /^[▾▸] Limits$/.test(t))).toHaveLength(1)
    // The rows above each section after the first.
    const above = async () => (await ui.findAll({ type: 'Box' })).filter((b: any) => String(b.key ?? b.props.key ?? '').startsWith('section-')).map((b: any) => b.props.marginTop)
    // Tasks is open, so the task file stands apart from it; Limits follows that, both folded.
    expect(await above()).toEqual([rows, 0])
    await ui.press({ key: 'group-tasks' })
    expect(await above()).toEqual([0, 0])
    // Open, the one in the middle stands apart from both.
    await ui.press({ key: 'taskfile' })
    await settle()
    expect(await above()).toEqual([rows, rows])
  })

test('Tasks leaves out a total of none', { options: { pane: 'work' } } as any, async ($, on) => {
  const board = [task('T-001', 'todo'), task('T-002', 'todo')]
  host(on, board)
  await $.session.start(START)
  const said = async () => {
    const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
    await pane.press({ key: 'group-tasks' })
    const shown = (await texts(pane)) as string[]
    await pane.unmount()
    const at = shown.indexOf('▸ Tasks')
    const next = shown.findIndex((t, i) => i > at && /^[▾▸]/.test(t))
    return shown.slice(at + 1, next < 0 ? undefined : next).join('')
  }
  expect(await said()).toBe(' · 2 ready')
})

test("folded, Project leaves out a block with no answer yet; open, it says so", { options: { pane: 'project' } } as any, async ($, on) => {
  const values = { branch: { id: 'branch', state: 'ok', text: 'main' }, tests: { id: 'tests', state: 'empty', text: 'no checks recorded yet' }, prs: { id: 'prs', state: 'auth', text: 'gh not signed in' } }
  host(on, [], { ready: { list: [readyDef('branch', true), readyDef('tests', true), readyDef('prs', true)], values } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain('no checks recorded yet')
  await pane.press({ key: 'group-checks' })
  const shown = (await texts(pane)) as string[]
  expect(shown.slice(shown.indexOf('▸ Project'))).toEqual(['▸ Project', ' · ', 'on main', ' · ', 'PRs gh not signed in'])
})

test('the bars sit under a Limits heading that folds to their figures, coloured as the bars are', BOARD_ONLY_BARS, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure({ ...measure(64), context: { window: 200000, percent: 72 } } as any)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  let shown = (await texts(ui)) as string[]
  // Open, since a figure is past 70%: the heading, then both bars.
  expect(shown).toEqual(expect.arrayContaining(['▾ Limits', 'Context', '5-hour']))
  expect(shown.indexOf('▾ Limits')).toBeLessThan(shown.indexOf('Context'))
  await ui.press({ key: 'group-limits' })
  shown = (await texts(ui)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['▸ Limits', 'context 72%', '5-hour 64%']))
  expect(shown).not.toContain('5-hour')
  // Folded, the compact button goes with its bar.
  expect(await ui.find({ key: 'compact' })).toBeUndefined()
  // Folded, each figure keeps its bar's colour: yellow from 70%, plain below.
  expect((await ui.find({ type: 'Text', text: 'context 72%' }))?.props.color).toBe('warning')
  expect((await ui.find({ type: 'Text', text: '5-hour 64%' }))?.props.color).toBeUndefined()
  await ui.press({ key: 'group-limits' })
  expect(await texts(ui)).toContain('▾ Limits')
})

test('folded, a limit running low says when it is back, while there is room', BOARD_ONLY_BARS, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure(measure(92) as any)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 90 } } as any)
  await ui.press({ key: 'group-limits' })
  const shown = (await texts(ui)) as string[]
  expect(shown).toContain('5-hour 92%')
  // Only the low one, not the weekly's.
  expect(shown.filter(t => t.startsWith(', resets'))).toEqual([', resets 12:00'])
  await ui.unmount()
  const narrow = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 50 } } as any)
  expect(await texts(narrow)).toContain('5-hour 92%')
  expect(await texts(narrow)).not.toContain(', resets 12:00')
})

test('a limit that has reset is not shown as full: no figure, and off the line; tomorrow is said', { options: { band: 'summary,usage', pane: 'usage' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [task('T-001', 'todo')], { time })
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure({ ...measure(92), rateLimits: [{ kind: 'five_hour', percentUsed: 92, resetsAt: '2026-10-12T12:00:00' }, { kind: 'seven_day', percentUsed: 20, resetsAt: '2026-10-13T14:00:00' }] } as any)
  time.now = new Date('2026-10-12T15:00:00').getTime()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // Nothing is low any more, so it is one line, without the one that reset.
  let shown = (await texts(pane)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['▸ Limits', 'weekly 20%']))
  expect(shown.some(t => t.includes('92%'))).toBe(false)
  await openLimits(pane)
  shown = (await texts(pane)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['5-hour', '–', 'reset', 'Weekly', 'resets tomorrow 14:00']))
  expect(shown.some(t => t.includes('92%'))).toBe(false)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await texts(band)).some((t: string) => t.includes('limit'))).toBe(false)
})

test('Limits is one line while there is room, and keeps the way you leave it', BOARD_ONLY_BARS, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure({ ...measure(21), context: { window: 200000, percent: 3 } } as any)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(ui)).toEqual(expect.arrayContaining(['▸ Limits', 'context 3%', '5-hour 21%']))
  await ui.press({ key: 'group-limits' })
  expect(await texts(ui)).toContain('▾ Limits')
  await ui.press({ key: 'group-limits' })
  // Folded by hand, it stays folded past 70%.
  await $.session.measure({ ...measure(21), context: { window: 200000, percent: 75 } } as any)
  expect(await label(ui, 'group-limits')).toBe('▸ Limits')
})

test('bars with another block between them still share one Limits heading, where the first bar sits', { options: { blocks: '{"ci": "echo green"}', pane: 'usage,checks,compact' } } as any, async ($, on) => {
  host(on, [task('T-001', 'todo')])
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure({ ...measure(18), context: { window: 200000, percent: 3 } } as any)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await openLimits(ui)
  const shown = (await texts(ui)) as string[]
  expect(shown.filter(t => /Limits$/.test(t))).toEqual(['▾ Limits'])
  // Limits (both bars) first, then Checks.
  expect(shown.indexOf('5-hour')).toBeLessThan(shown.indexOf('Context'))
  expect(shown.indexOf('Context')).toBeLessThan(shown.indexOf('▾ Project'))
})

test('the pane opens with modBOARD, this session\'s name, then Tasks, whose totals show once it is folded', BOARD_ONLY, async ($, on) => {
  host(on, [task('T-001', 'todo'), { ...task('T-002', 'todo'), after: ['T-003'], waitingOn: ['T-003'] }, task('T-003', 'claimed', 'codex'), task('T-004', 'done')])
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(ui)) as string[]
  // Open, each group counts its own, so the heading doesn't say it too.
  expect(shown.slice(0, 10)).toEqual(['modBOARD', ' · ', 'claude 1', 'open in browser ›', '✓ ', 'All clear', ' · checked Tasks', '▾ Tasks', '▾ In progress', ' · 1'])
  expect(shown.filter(t => /^[▾▸] (Ready|Waiting|Done)$/.test(t))).toEqual(['▸ Ready', '▸ Waiting', '▸ Done'])
  // Tasks is a heading that folds, as Limits is: the groups go, their totals come.
  expect(shown).toContain('▾ In progress')
  await ui.press({ key: 'group-tasks' })
  const folded = (await texts(ui)) as string[]
  expect(folded).toContain('▸ Tasks')
  expect(folded).toContain(' · 1 ready · 1 waiting · 1 done')
  expect((await ui.find({ type: 'Text', text: '1 in progress' }))?.props.color).toBe('success')
  expect(folded.some(t => /In progress|Ready|Waiting|Done$/.test(t))).toBe(false)
  await ui.press({ key: 'group-tasks' })
  expect((await texts(ui)) as string[]).toContain('▾ In progress')
  const logo = (await ui.find({ type: 'Text', text: 'modBOARD' }))?.props
  expect([logo?.color, logo?.bold, logo?.size]).toEqual(['success', true, 'heading'])
})

// The plugin's store, kept in a map the test can read and seed.
function store(on: On, seed: Record<string, unknown> = {}) {
  const kept = new Map(Object.entries(seed))
  on('store.get', (_$, e: any) => ({ value: kept.get(e.key) }))
  on('store.set', (_$, e: any) => {
    kept.set(e.key, e.value)
    return { value: undefined }
  })
  return kept
}

test('blocks opens the pane at the list of blocks alone; ticks change the board; modBOARD shows it', { options: { band: 'summary,board' } } as any, async ($, on) => {
  const calls = host(on, [task('T-001', 'claimed', 'codex')])
  const kept = store(on)
  const opened: any[] = []
  on('ui.open', (_$, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  const shown = (await texts(band)) as string[]
  // It sits just before modBOARD.
  expect(shown.indexOf('edit')).toBe(shown.indexOf('modBOARD') - 1)
  // Bold, in the logo's cap orange.
  const look = (await band.find({ type: 'Text', text: 'edit' }))?.props
  expect([look?.bold, look?.color]).toEqual([true, '#F27238'])
  const before = (calls: string[][]) => calls.filter(c => c[2] === 'view').length
  const views = before(calls)
  await band.press({ key: 'blocks' })
  expect(opened.map(e => e.id)).toEqual(['modboard'])
  // Straight to the list: no read of the board first.
  expect(before(calls)).toBe(views)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  let list = (await texts(pane)) as string[]
  // Only the list: no board under it.
  expect(list.slice(0, 2)).toEqual(['‹ back to the board', 'Blocks'])
  expect(await pane.find({ key: 'group-in-progress' })).toBeUndefined()
  // The default pane: work and todo ticked; the rest not. The bars sit
  // folded below, under a ▸ limits row with no tick of its own.
  expect(list.filter(t => t.startsWith('[x] '))).toHaveLength(2)
  // What is on in it is beside it, so nothing has to be opened to know.
  expect(list.slice(-2)).toEqual(['▸ Limits', ' · Plan, Context'])
  // Name and description are two texts, the name in a fixed-width box.
  expect(list[list.indexOf('[ ] Agents') + 1]).toBe('who is connected')
  // What the band or another block shows already is left off the list.
  for (const name of ['model', 'effort', 'clock', 'context']) expect(await pane.find({ key: `pick-${name}` })).toBeUndefined()
  // Ticks in the cap's orange, as blocks on the band is.
  // Only the tick: a ticked block's name is plain text, its description grey.
  expect((await pane.find({ type: 'Text', text: /^\[x\]$/ }))?.props.color).toBe('#F27238')
  const tasksRow = (await pane.find({ type: 'Text', text: /^\[x\] Tasks/ }))?.props
  expect([tasksRow?.color, tasksRow?.dimColor]).toEqual([undefined, undefined])
  expect((await pane.find({ type: 'Text', text: "who's doing what" }))?.props.dimColor).toBe(true)
  expect((await pane.find({ type: 'Text', text: /^\[ \] Agents/ }))?.props.dimColor).toBe(true)
  await pane.press({ key: 'pick-agents' })
  await pane.press({ key: 'pick-work' })
  list = (await texts(pane)) as string[]
  expect(list.filter(t => t.startsWith('[x] '))).toHaveLength(2)
  // There is no Done: each tick is saved as it is made. The logo, modBOARD, shows the board: work gone, agents there.
  expect(await pane.find({ key: 'blocks-done' })).toBeFalsy()
  await band.press({ key: 'board' })
  expect(await pane.find({ key: 'group-in-progress' })).toBeUndefined()
  expect((await texts(pane)).some((t: string) => t.includes('codex'))).toBe(true)
  // Kept between sessions, with the setting it was ticked from.
  expect(kept.get('paneBlocks')).toEqual({ from: 'work,project,todo,compact,usage', blocks: ['project', 'todo', 'compact', 'usage', 'agents'] })
})

test('‹ back to the board is on every tab of the list, in blue, and shows the board without closing the panel', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')])
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const closed: string[] = []
  on('ui.close', (_$, e: any) => (closed.push(e.id), { value: undefined }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  for (const surface of ['terminal', 'desktop'] as const) {
    const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
    for (const tab of ['blocks', 'order', 'look']) {
      if (await pane.find({ key: 'group-in-progress' })) await band.press({ key: 'blocks' })
      await pane.press({ key: `tab-${tab}` })
      expect((await pane.find({ type: 'Text', text: '‹ back to the board' }))?.props.color).toBe('#4F86B8')
      await pane.press({ key: 'list-back' })
      expect(await pane.find({ key: 'list-back' })).toBeUndefined()
      expect(await label(pane, 'group-in-progress')).toBe('▾ In progress')
    }
    await band.press({ key: 'blocks' })
    await pane.unmount()
  }
  expect(closed).toEqual([])
})

test('modBOARD on the list of blocks turns the pane to the board instead of closing it', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')])
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const closed: string[] = []
  on('ui.close', (_$, e: any) => {
    closed.push(e.id)
    return { value: undefined }
  })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await band.press({ key: 'board' })
  expect(closed).toEqual([])
  expect(await label(pane, 'group-in-progress')).toBe('▾ In progress')
  await band.press({ key: 'board' })
  expect(closed).toEqual(['modboard'])
})

test('a pane changed in /config since the list was ticked wins over it', { options: { pane: 'work,agents' } } as any, async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')])
  store(on, { paneBlocks: { from: 'work,todo,compact,usage', blocks: ['usage'] } })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await label(pane, 'group-in-progress')).toBe('▾ In progress')
})

test('the ticked list comes back in the next session', async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')])
  store(on, { paneBlocks: { from: 'work,todo,compact,usage', blocks: ['agents'] } })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await pane.find({ key: 'group-in-progress' })).toBeUndefined()
  expect((await texts(pane)).some((t: string) => t.includes('codex'))).toBe(true)
})

test('blocks pressed again while the list shows closes the pane; from the board it shows the list', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')])
  store(on)
  const opened: string[] = []
  on('ui.open', (_$, e: any) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  const closed: string[] = []
  on('ui.close', (_$, e: any) => {
    closed.push(e.id)
    return { value: undefined }
  })
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  await band.press({ key: 'blocks' })
  expect(closed).toEqual(['modboard'])
  // With the board showing, it turns the pane to the list and keeps it open.
  await band.press({ key: 'board' })
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await texts(pane))[1]).toBe('Blocks')
  expect(opened).toEqual(['modboard', 'modboard'])
  expect(closed).toEqual(['modboard'])
})

test('blocks of your own are on the list under project, which shows them under a Project heading', { options: { blocks: '{"ci": "echo green"}' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const listed = (await texts(pane)) as string[]
  expect(listed).toContain('▸ Project')
  // Folded, its rows are hidden.
  expect(listed.some(t => t.startsWith('[x] CI'))).toBe(false)
  await pane.press({ key: 'fold-project' })
  // Opened, your own block shows under it, set in /config, so not pressable here.
  const opened = (await texts(pane)) as string[]
  expect(opened[opened.indexOf('[x] CI') + 1]).toBe('your own · /config')
  expect(await pane.find({ key: 'mine-ci' })).toBeUndefined()
  // Project is on the default pane already, so the board shows it.
  await band.press({ key: 'board' })
  expect(await label(pane, 'group-checks')).toBe('▾ Project')
  expect(await texts(pane)).toEqual(expect.arrayContaining(['ci', 'green']))
})

test('a command block that fails keeps its last result, says its age, then that it is not updating', { options: { blocks: '{"tests": "echo 42 passed"}', pane: 'checks' } } as any, async ($, on) => {
  const time = { now: NOW }
  const shell = { failing: new Set<string>() }
  host(on, [], { time, shell })
  // The commands' 30-second timer, run when the test says.
  let tick = () => {}
  on('clock.every', (_$, e: any) => (e.ms === 30_000 ? new Promise(resolve => (tick = () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  const run = async () => {
    tick()
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  await $.session.start(START)
  let pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toEqual(expect.arrayContaining(['tests', '42 passed']))
  expect(((await texts(pane)) as string[]).some(t => /ago|updating/.test(t))).toBe(false)
  // It fails: the last result stays, and once it is old, it says how old, in grey.
  shell.failing.add('echo 42 passed')
  time.now = NOW + 6 * 60_000
  await run()
  expect(await texts(pane)).toContain('42 passed')
  expect((await pane.find({ type: 'Text', text: ' · 6 min ago' }))?.props.dimColor).toBe(true)
  // Failing for 5 minutes: not updating since its last success, in yellow.
  // (The state is as before, so nothing redraws on its own; in a session the
  // turning minute redraws the pane. Here a fresh drawing reads the new time.)
  time.now = NOW + 12 * 60_000
  await run()
  await pane.unmount()
  pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const stale = await pane.find({ type: 'Text', text: ' · not updating since 09:41' })
  expect(stale?.props.color).toBe('warning')
  expect(await texts(pane)).toContain('42 passed')
  // Folded, the heading names it in yellow.
  await pane.press({ key: 'group-checks' })
  expect((await pane.find({ type: 'Text', text: 'tests not updating' }))?.props.color).toBe('warning')
  await pane.press({ key: 'group-checks' })
  // It works again: fresh, nothing after it.
  shell.failing.clear()
  await run()
  expect(((await texts(pane)) as string[]).some(t => /ago|updating/.test(t))).toBe(false)
})

test('a handoff lists the files its work changed, as many as fit, then how many more', async ($, on) => {
  const files = ['api/auth.ts', 'src/login.tsx', 'src/form.css', 'src/routes.ts', 'test/login.test.ts']
  host(on, [{ ...task('T-005', 'todo'), notes: [{ at: '', by: 'claude 1', text: 'HANDOFF: half done', where: { ...WHERE, files } }] }], { home: '/Users/me' })
  await $.session.start(START)
  const wide = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 120 } } as any)
  await wide.press({ key: 'task-T-005' })
  expect(await texts(wide)).toContain('files')
  expect(await texts(wide)).toContain(files.join(', '))
  await wide.unmount()
  const narrow = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 60 } } as any)
  expect(await texts(narrow)).toContain('api/auth.ts, src/login.tsx +3')
  await narrow.unmount()
})

test('under Checks a success is green, a failure red, anything else plain', { options: { blocks: '{"ci": "echo success", "tests": "echo 1 failed, 41 passed", "unit": "echo ✓ 42 passed", "lint": "echo 42 passed, 0 failed", "branch": "echo login"}', pane: 'checks' } } as any, async ($, on) => {
  host(on, [])
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const colour = async (text: string) => (await pane.find({ type: 'Text', text }))?.props.color
  expect(await colour('success')).toBe('success')
  expect(await colour('1 failed, 41 passed')).toBe('error')
  expect(await colour('✓ 42 passed')).toBe('success')
  expect(await colour('42 passed, 0 failed')).toBe('success')
  expect(await colour('login')).toBeUndefined()
})

test('a command that keeps working is not written again every run, so the pane is not redrawn for nothing', { options: { blocks: '{"ci": "echo success"}', pane: 'checks' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  let tick = () => {}
  on('clock.every', (_$, e: any) => (e.ms === 30_000 ? new Promise(resolve => (tick = () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  const writes: string[] = []
  on('state.set', (_$, e: any, next: any) => {
    if (String(e.key ?? e.name ?? '').includes('commandState')) writes.push(String(time.now))
    return next(e)
  })
  await $.session.start(START)
  // The first run starts with the session but doesn't hold up its start.
  await new Promise(resolve => setTimeout(resolve, 20))
  const before = writes.length
  // The first run is written: the test sees writes.
  expect(before).toBeGreaterThan(0)
  for (const after of [30, 60, 90]) {
    time.now = NOW + after * 1000
    tick()
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  expect(writes.length).toBe(before)
})

test('project with nothing ticked under it is not on the pane at all', { options: { pane: 'work,checks' } } as any, async ($, on) => {
  host(on, [])
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown.some(t => /Project/.test(t))).toBe(false)
  expect(shown.some(t => /No blocks on yet/.test(t))).toBe(false)
  expect(shown).toContain('modBOARD')
})

test('agents names who is connected, in name order: green while seen lately, grey and when once quiet', { options: { pane: 'agents' } } as any, async ($, on) => {
  const ago = (s: number) => new Date(NOW - s * 1000).toISOString()
  const live = [{ name: 'codex 1', lastSeen: ago(250) }, { name: 'claude 10', lastSeen: ago(5) }, { name: 'claude 1', lastSeen: ago(10) }]
  // Who is on what is Tasks' to say.
  host(on, [task('T-001', 'claimed', 'claude 1')], { live })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await under(pane)).toEqual(['Agents', '● ', 'claude 1 (this chat)', '● ', 'claude 10', '○ ', 'codex 1 seen 4 m ago'])
  // One a line, as on the page.
  expect((await pane.find({ key: 'live-codex 1' }))?.props.paddingLeft).toBe(2)
  expect((await pane.find({ type: 'Text', text: '● ' }))?.props.color).toBe('success')
  // Its name is a heading, as every block's; the rest isn't pressable, so it is grey.
  expect((await pane.find({ type: 'Text', text: 'Agents' }))?.props.bold).toBe(true)
  for (const text of ['claude 1 (this chat)', 'codex 1 seen 4 m ago']) expect((await pane.find({ type: 'Text', text }))?.props.dimColor).toBe(true)
})

// ── The pixel clock, the weather and the alarm ──────────────────────────────

// Open-Meteo, as the host's fetch answers it: the place, then the weather.
function openMeteo(on: On, { down = false, results = [{ latitude: 12.97, longitude: 77.59, name: 'Bengaluru' }] as any[], night = false } = {}) {
  const urls: string[] = []
  on('http.fetch', (_$, e: any) => {
    urls.push(e.url)
    if (down) return { value: { status: 503, ok: false, headers: {}, text: '' } }
    const text = e.url === 'https://ipapi.co/json/'
      ? JSON.stringify({ city: 'Bengaluru', latitude: 12.97, longitude: 77.59 })
      : e.url.includes('geocoding')
      ? JSON.stringify({ results })
      : JSON.stringify({ current: { temperature_2m: 18.4, weather_code: 0, is_day: night ? 0 : 1 }, daily: { temperature_2m_max: [24.2] } })
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  return urls
}

const settle = () => new Promise(resolve => setTimeout(resolve, 20))
const PIXEL = { options: { band: 'pixel-clock,weather', pane: 'pixel-clock', location: 'Bengaluru' } } as any

test('the pixel clock draws the time three rows tall, with the weather beside it', PIXEL, async ($, on) => {
  host(on, [])
  store(on)
  const urls = openMeteo(on)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = await under(pane)
  expect(shown[0]).toBe('▾ Clock')
  expect(shown.slice(1, 4)).toEqual(['█▀█ █▀█   █ █ ▀█ ', '█ █ ▀▀█ ▀ ▀▀█  █ ', '█▄█ ▄▄█ ▀   █ ▄█▄'])
  expect(shown.slice(4)).toEqual(['☀ 18°', 'Bengaluru', 'Clear · High 24°', 'set alarm'])
  // Only the location is sent, and only to Open-Meteo.
  expect(urls.every(u => u.startsWith('https://geocoding-api.open-meteo.com/') || u.startsWith('https://api.open-meteo.com/'))).toBe(true)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['09:41', '☀ 18°'])
})

test('after dark clear is a moon, and a name with more than one place says which', PIXEL, async ($, on) => {
  host(on, [])
  store(on)
  openMeteo(on, { night: true, results: [{ latitude: 1, longitude: 2, name: 'Bengaluru', admin1: 'Karnataka', country: 'India' }, { latitude: 3, longitude: 4, name: 'Bengaluru', admin1: 'Ohio', country: 'United States' }] })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await under(pane)).slice(4, 7)).toEqual(['☾ 18°', 'Bengaluru, Karnataka', 'Clear · High 24°'])
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['09:41', '☾ 18°'])
})

test('a place set on the page or in a terminal shows here the second your settings change', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  const weatherAt = { now: { weather: 'Berlin', latitude: 52.5, longitude: 13.4 } as any }
  host(on, [], { weatherAt })
  store(on)
  const urls = openMeteo(on)
  const files: Record<string, number> = { '/home/.config/modboard/settings.json': 1 }
  on('fs.stat', (_$, e: any) => (e.path in files ? { value: { kind: 'file', size: 10, mtimeMs: files[e.path], isLink: false } } : Promise.reject(new Error('ENOENT'))) as any)
  let waiting: ((v: any) => void)[] = []
  const second = async () => {
    const now = waiting
    waiting = []
    for (const r of now) r({ value: undefined })
    await settle()
  }
  on('clock.every', (_$, e: any) => (e.ms === 1_000 ? new Promise(resolve => waiting.push(resolve)) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const place = async () => (await under(pane))[5]
  expect(await place()).toBe('Berlin')
  const reads = urls.length
  // Something else in your settings changes: the weather isn't read for it.
  files['/home/.config/modboard/settings.json'] = 2
  await second()
  expect(urls.length).toBe(reads)
  weatherAt.now = { weather: 'Oslo', latitude: 59.9, longitude: 10.7 }
  files['/home/.config/modboard/settings.json'] = 3
  await second()
  expect(await place()).toBe('Oslo')
})

test('with no location set, nothing is fetched and the clock stands alone', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  const urls = openMeteo(on)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(urls).toEqual([])
  expect((await under(pane)).slice(4)).toEqual(['set city', 'set alarm'])
})

test('offline, the weather keeps the last reading and says how old it is', PIXEL, async ($, on) => {
  host(on, [])
  store(on, { configPlace: { from: 'Bengaluru', place: { latitude: 12.97, longitude: 77.59, name: 'Bengaluru' } }, weather: { from: '12.97,77.59|false', reading: { temp: 21, high: 26, code: 61, place: 'Bengaluru', at: NOW - 90 * 60_000 } } })
  openMeteo(on, { down: true })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain('Rain · High 26° · read 90 min ago')
  // All of it is grey: none of it is now.
  const temp = await exactly(pane, '☂ 21°')
  expect([temp?.bold, temp?.dimColor]).toEqual([false, true])
})

type SharedAlarmsFile = { times: string[]; once: any[]; active: string | null; rang: { key: string; stopped: boolean } | null }
const SESSION = 'aaaa1111-2222-3333-4444-555566667777'

// A session open at 09:40 whose clock turns to 09:41.
async function intoTheMinute($: any, on: On, time: { now: number }, between?: () => void) {
  // More than one thing runs every 5 s: turn them all.
  const waiting: ((v: any) => void)[] = []
  on('clock.every', (_$, e: any) => (e.ms === 5_000 ? new Promise(resolve => waiting.push(resolve)) : new Promise(() => {})) as any)
  time.now = NOW - 60_000
  await $.session.start(START)
  await settle()
  between?.()
  time.now = NOW
  for (const go of waiting.splice(0)) go({ value: undefined })
  await settle()
}

test('an alarm set for this minute rings: toast, notification, sound, and a stop button', { options: { band: 'pixel-clock', pane: 'pixel-clock', alarm: '9:41' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  store(on)
  const toasts: string[] = []
  const notes: string[] = []
  const played: any[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('ui.notify', (_$, e: any) => (notes.push(e.text), { value: { isSent: true, channel: 'test' } }))
  on('audio.play', (_$, e: any) => (played.push(e), { value: undefined }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  await intoTheMinute($, on, time)
  expect(toasts).toContain('⏰ 09:41')
  expect(notes).toEqual(["It's 09:41."])
  expect(played).toHaveLength(1)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏰ 09:41'])
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'alarm-stop' })
  expect(await texts(band)).toEqual(['09:41  ⏰ 09:41'])
})

test('/board alarm sets, lists and clears alarms, kept between sessions', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  const kept = store(on)
  await $.session.start(START)
  const run = async (args: string) => ((await $.command.run({ command: 'board', args } as any)) as any).text
  expect(await run('alarm')).toBe('No alarm set.')
  // A time rings once; days after it make it repeat.
  expect(await run('alarm 7:30pm')).toBe('Once at 19:30')
  expect(await run('alarm 07:05 daily')).toBe('Alarm set for 07:05, every day.\nOnce at 19:30')
  expect(await run('alarm 06 : 06 am')).toBe('Alarm set for 07:05, every day.\nOnce at 19:30\nOnce at 06:06')
  expect(await run('alarm tea')).toMatch(/is not a time/)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['09:41  ⏰ 19:30'])
  expect((kept.get('alarms') as any).times).toEqual(['07:05'])
  expect((kept.get('reminders') as any).map((r: any) => r.at)).toEqual(['19:30', '06:06'])
  expect(await run('alarm off 19:30')).toBe('Alarm set for 07:05, every day.\nOnce at 06:06')
  expect(await run('alarm off')).toBe('Alarm off.')
})

test('an alarm set once rings at its time, then is gone: it does not carry on into tomorrow', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  const kept = store(on)
  const rung = bell(on)
  const waiting: ((v: any) => void)[] = []
  on('clock.every', { ms: 5_000 } as any, () => new Promise(resolve => waiting.push(resolve)) as any)
  time.now = NOW - 60_000
  await $.session.start(START)
  await settle()
  await $.command.run({ command: 'board', args: 'alarm 9:41' } as any)
  time.now = NOW
  for (const go of waiting.splice(0)) go({ value: undefined })
  await settle()
  expect(rung.notes).toEqual(["It's 09:41."])
  expect(rung.toasts).toContain('⏰ 09:41')
  expect(kept.get('reminders')).toEqual([])
  expect(((await $.command.run({ command: 'board', args: 'alarm' } as any)) as any).text).toBe('No alarm set.')
})

// What rang: toasts and notifications, and how many chimes played.
function bell(on: On) {
  const rung = { toasts: [] as string[], notes: [] as string[], chimes: 0 }
  on('ui.toast', (_$, e: any) => (rung.toasts.push(e.text), { value: undefined }))
  on('ui.notify', (_$, e: any) => (rung.notes.push(e.text), { value: { isSent: true, channel: 'test' } }))
  on('audio.play', () => (rung.chimes++, { value: undefined }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  return rung
}

test('a task flagged to ring rings when it turns done, whoever finished it; one done before stays quiet', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const flagged = { ...task('T-004', 'claimed', 'codex 1'), title: 'Ship release', ring: true }
  const before = { ...task('T-001', 'done'), ring: true }
  const list = [flagged, before, task('T-002', 'claimed', 'codex 1')]
  host(on, list)
  store(on)
  const rung = bell(on)
  await $.session.start(START)
  await settle()
  expect(rung.toasts.filter(t => t.startsWith('⏰'))).toEqual([])
  // Codex finishes both; only the flagged one rings.
  list[0] = { ...flagged, status: 'done', claim: null, notes: [{ at: '', by: 'codex 1', text: 'VERIFIED: tagged v1.0' }] }
  list[2] = { ...task('T-002', 'done') }
  // Any board tool reads the board again, as the 3-second poll does.
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  await settle()
  expect(rung.toasts).toContain('⏰ T-004 done · Ship release')
  expect(rung.notes).toEqual(['T-004 done: Ship release (by codex 1)'])
  expect(rung.chimes).toBe(3)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏰ T-004 done · Ship release'])
})

test('another board read in between does not make old done tasks ring', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const old = [{ ...task('T-001', 'done'), title: 'Ship release', ring: true }]
  const list = [...old]
  const board = { dir: '/repo/.modboard' }
  host(on, list, { board })
  store(on)
  const rung = bell(on)
  await $.session.start(START)
  await settle()
  // Another project's board, or a fresh empty one, is read (another session).
  board.dir = '/elsewhere/.modboard'
  list.length = 0
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  await settle()
  // Back to this board: its done task was done all along, so nothing rings.
  board.dir = '/repo/.modboard'
  list.push(...old)
  await $.tool.call({ tool: 'mcp__modboard__board_list' } as any)
  await settle()
  expect(rung.toasts.filter(t => t.startsWith('⏰'))).toEqual([])
  expect(rung.chimes).toBe(0)
})

test('board_add with ring flags the task on the board', async ($, on) => {
  const calls = host(on, [])
  await $.session.start(START)
  await $.tool.call({ tool: 'mcp__modboard__board_add', title: 'Ship release', ring: true } as any)
  expect(calls.find(argv => argv.includes('add'))?.slice(2)).toEqual(['add', '--ring', '--as', 'claude 1', '--', 'Ship release'])
})

test('board_claim with no id takes the next ready task; board_add and board_done pass waits, labels and review', async ($, on) => {
  const calls = host(on, [])
  await $.session.start(START)
  const argv = (cmd: string) => calls.findLast(a => a.includes(cmd))?.slice(2)
  await $.tool.call({ tool: 'mcp__modboard__board_claim', labels: ['kind=bug'] } as any)
  expect(argv('claim')).toEqual(['claim', '--next', '--label', 'kind=bug', '--as', 'claude 1'])
  await $.tool.call({ tool: 'mcp__modboard__board_claim', id: 'T-004' } as any)
  expect(argv('claim')).toEqual(['claim', 'T-004', '--as', 'claude 1'])
  await $.tool.call({ tool: 'mcp__modboard__board_add', title: 'Ship', after: ['T-001', 'T-002'], labels: ['kind=release'] } as any)
  expect(argv('add')).toEqual(['add', '--after', 'T-001,T-002', '--label', 'kind=release', '--as', 'claude 1', '--', 'Ship'])
  await $.tool.call({ tool: 'mcp__modboard__board_add', todo: 'signup crash' } as any)
  expect(argv('add')).toEqual(['add', '--todo=signup crash', '--as', 'claude 1'])
  await $.tool.call({ tool: 'mcp__modboard__board_remove', id: 'T-009' } as any)
  expect(argv('remove')).toEqual(['remove', 'T-009', '--as', 'claude 1'])
  await $.tool.call({ tool: 'mcp__modboard__board_done', id: 'T-004', note: 'ran it', review: true } as any)
  expect(argv('done')).toEqual(['done', 'T-004', '--note=ran it', '--review', '--as', 'claude 1'])
})

test('board_alarm rings now with its note, but not twice in a minute, and needs a note', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  const rung = bell(on)
  await $.session.start(START)
  const alarm = async (input: object) => ((await $.tool.call({ tool: 'mcp__modboard__board_alarm', ...input } as any)) as any).result
  expect(await alarm({ note: '' })).toMatch(/needs a note/)
  expect(await alarm({ note: 'deploy is green' })).toBe('rang the alarm: deploy is green')
  await settle()
  expect(rung.notes).toEqual(['deploy is green'])
  expect(await alarm({ note: 'again' })).toMatch(/not twice in a minute/)
})

test('board_alarm sets a one-off alarm at a time or in minutes, shown on the clock and in /board alarm', { options: { band: 'pixel-clock', pane: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  const kept = store(on)
  await $.session.start(START)
  const alarm = async (input: object) => ((await $.tool.call({ tool: 'mcp__modboard__board_alarm', ...input } as any)) as any).result
  expect(await alarm({ note: 'check the deploy', inMinutes: 20 })).toBe('the alarm rings once at 10:01: check the deploy')
  expect(await alarm({ note: 'standup', at: '6pm' })).toBe('the alarm rings once at 18:00: standup')
  expect(await alarm({ note: 'x', at: 'soon' })).toMatch(/is not a time/)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain('⏰ 10:01 · check the deploy · 2 set')
  expect((kept.get('reminders') as any).map((r: any) => r.at)).toEqual(['10:01', '18:00'])
  const listed = ((await $.command.run({ command: 'board', args: 'alarm' } as any)) as any).text
  expect(listed).toBe('Once at 10:01: check the deploy\nOnce at 18:00: standup')
})

test('board_alarm_off clears one-off alarms, all or just one time', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  const kept = store(on)
  await $.session.start(START)
  const call = async (tool: string, input: object) => ((await $.tool.call({ tool: `mcp__modboard__${tool}`, ...input } as any)) as any).result
  await call('board_alarm', { note: 'a', at: '14:00' })
  await call('board_alarm', { note: 'b', at: '18:00' })
  expect(await call('board_alarm_off', { at: 'soon' })).toMatch(/is not a time/)
  await call('board_alarm_off', { at: '2pm' })
  expect((kept.get('reminders') as any).map((r: any) => r.at)).toEqual(['18:00'])
  expect(await call('board_alarm_off', {})).toBe('Alarm off.')
  expect(kept.get('reminders')).toEqual([])
})

test('a one-off alarm rings once at its minute with its note, then is gone', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  const kept = store(on, { reminders: [{ at: '09:41', note: 'check the deploy' }, { at: '18:00', note: 'standup' }] })
  const rung = bell(on)
  await $.session.start(START)
  await settle()
  expect(rung.toasts).toContain('⏰ 09:41 · check the deploy')
  expect(rung.notes).toEqual(['check the deploy'])
  expect(kept.get('reminders')).toEqual([{ at: '18:00', note: 'standup' }])
})

// The question dialog, answered with `answer`; undefined stands for Esc.
function asks(on: On, answer: string | undefined) {
  const asked: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' } as any, (_$, e: any) => {
    const question = e.questions?.[0]?.question
    asked.push(question)
    if (answer === undefined) throw new Error('dismissed')
    return { result: { questions: e.questions, answers: { [question]: answer } } } as any
  })
  return asked
}

const pickClock = async ($: any) => {
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'pick-pixel-clock' })
  await band.press({ key: 'board' })
  await settle()
  return pane
}
const CHOOSE = { options: { band: 'summary,board' } } as any

test('ticking the pixel clock asks for a location; a typed city gets the weather', CHOOSE, async ($, on) => {
  host(on, [])
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  openMeteo(on)
  const asked = asks(on, 'Bengaluru')
  const pane = await pickClock($)
  expect(asked).toHaveLength(1)
  expect(await texts(pane)).toContain('Bengaluru')
  expect((kept.get('location') as any).name).toBe('Bengaluru')
})

test('Use my location reads the city from the IP, once', CHOOSE, async ($, on) => {
  host(on, [])
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const urls = openMeteo(on)
  asks(on, 'Use my location (from my IP)')
  await $.session.start(START)
  await pickClock($)
  expect((kept.get('location') as any).name).toBe('Bengaluru')
  expect(urls.filter(u => u === 'https://ipapi.co/json/')).toHaveLength(1)
  expect(urls.some(u => u.startsWith('https://api.open-meteo.com/'))).toBe(true)
})

test('Esc means no weather and ticking again does not ask again; /board location asks again', CHOOSE, async ($, on) => {
  host(on, [])
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const urls = openMeteo(on)
  const asked = asks(on, undefined)
  await $.session.start(START)
  const pane = await pickClock($)
  expect(asked).toHaveLength(1)
  expect(urls).toEqual([])
  expect(await texts(pane)).toContain('set city')
  // Unticked and ticked again: no second question.
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  await pane.press({ key: 'pick-pixel-clock' })
  await pane.press({ key: 'pick-pixel-clock' })
  await band.press({ key: 'board' })
  await settle()
  expect(asked).toHaveLength(1)
  const said = ((await $.command.run({ command: 'board', args: 'location' } as any)) as any).text
  expect(asked).toHaveLength(2)
  expect(said).toMatch(/No weather for now/)
})

test('board_location lets Claude ask when the person says to add a location for the weather', async ($, on) => {
  host(on, [])
  const kept = store(on)
  openMeteo(on)
  asks(on, 'Bengaluru')
  await $.session.start(START)
  const out = ((await $.tool.call({ tool: 'mcp__modboard__board_location' } as any)) as any).result
  expect(out).toBe('Weather for Bengaluru. Change it with /board location.')
  expect((kept.get('location') as any).name).toBe('Bengaluru')
})

test('a task done while the mod reloads still rings: what was seen done outlives the reload', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const list = [{ ...task('T-003', 'claimed', 'me'), title: 'Alarm demo', ring: true }]
  host(on, list)
  store(on)
  const rung = bell(on)
  await $.session.start(START)
  await settle()
  list[0] = { ...list[0]!, status: 'done', claim: null }
  // A reload runs session.start again; the next read must still ring.
  await $.session.start(START)
  await settle()
  expect(rung.toasts).toContain('⏰ T-003 done · Alarm demo')
})

test('a chat opened inside an alarm\'s minute stays quiet: it rang, and may be stopped, in another', { options: { band: 'pixel-clock', alarm: '9:41' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  const rung = bell(on)
  await $.session.start(START)
  await settle()
  expect(rung.notes).toEqual([])
  expect(rung.chimes).toBe(0)
})

test('a daily alarm sounds only in the chat in use; the others show it on the clock', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const time = { now: NOW }
  const file: SharedAlarmsFile = { times: ['09:41'], once: [], active: null, rang: null }
  const calls = host(on, [], { time, alarmsFile: file })
  store(on)
  const rung = bell(on)
  await intoTheMinute($, on, time, () => void (file.active = 'another-chat'))
  // Opening this chat made it the one in use; then the person typed in another.
  expect(calls).toContainEqual(expect.arrayContaining(['alarm', '--active', SESSION]))
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏰ 09:41'])
  expect([rung.chimes, rung.notes, rung.toasts]).toEqual([0, [], []])
})

test('stop in the chat that rings stops it in every chat; a chat that reads it stopped goes quiet', { options: { band: 'pixel-clock', pane: 'pixel-clock' } } as any, async ($, on) => {
  const time = { now: NOW }
  const file: SharedAlarmsFile = { times: ['09:41'], once: [], active: null, rang: null }
  const calls = host(on, [], { time, alarmsFile: file })
  store(on)
  const rung = bell(on)
  await intoTheMinute($, on, time)
  expect(rung.notes).toEqual(["It's 09:41."])
  expect(rung.chimes).toBe(1)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'alarm-stop' })
  expect(calls).toContainEqual(expect.arrayContaining(['alarm', '--stop', '2026-10-12 09:41']))
  expect(file.rang).toEqual({ key: '2026-10-12 09:41', stopped: true })
})

test('stopped in another chat, the alarm leaves this one\'s clock the second sync reads the file', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const time = { now: NOW }
  const file: SharedAlarmsFile = { times: ['09:41'], once: [], active: null, rang: null }
  host(on, [], { time, alarmsFile: file })
  store(on)
  bell(on)
  const stamps: Record<string, number> = { '/home/.config/modboard/alarms.json': 1 }
  on('fs.stat', (_$, e: any) => (e.path in stamps ? { value: { kind: 'file', size: 10, mtimeMs: stamps[e.path], isLink: false } } : Promise.reject(new Error('ENOENT'))) as any)
  const seconds: ((v: any) => void)[] = []
  on('clock.every', { ms: 1_000 } as any, () => new Promise(resolve => seconds.push(resolve)) as any)
  await intoTheMinute($, on, time, () => void (file.active = 'another-chat'))
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏰ 09:41'])
  // The other chat's stop writes the file; sync sees it change.
  file.rang = { key: '2026-10-12 09:41', stopped: true }
  stamps['/home/.config/modboard/alarms.json'] = 2
  for (const go of seconds.splice(0)) go({ value: undefined })
  await settle()
  // The time again, and the alarm still set for tomorrow.
  expect(await texts(band)).toEqual(['09:41  ⏰ 09:41'])
})

test('stopped in another chat, the alarm leaves this one\'s clock by the next tick, without sync', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const time = { now: NOW }
  const file: SharedAlarmsFile = { times: ['09:41'], once: [], active: null, rang: null }
  host(on, [], { time, alarmsFile: file })
  store(on)
  bell(on)
  const ticks: ((v: any) => void)[] = []
  on('clock.every', { ms: 5_000 } as any, () => new Promise(resolve => ticks.push(resolve)) as any)
  time.now = NOW - 60_000
  await $.session.start(START)
  await settle()
  file.active = 'another-chat'
  time.now = NOW
  for (const go of ticks.splice(0)) go({ value: undefined })
  await settle()
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏰ 09:41'])
  // The other chat's stop; no file watch tells this one. The next tick does.
  file.rang = { key: '2026-10-12 09:41', stopped: true }
  time.now = NOW + 5_000
  for (const go of ticks.splice(0)) go({ value: undefined })
  await settle()
  expect(await texts(band)).toEqual(['09:41  ⏰ 09:41'])
})

test('an alarm set once, rung in the chat in use, shows quietly here', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  const time = { now: NOW }
  const file: SharedAlarmsFile = { times: [], once: [], active: 'another-chat', rang: null }
  host(on, [], { time, alarmsFile: file })
  store(on)
  const rung = bell(on)
  // The other chat took it at 09:41 and rang it; this one reads the file.
  await intoTheMinute($, on, time, () => void (file.rang = { key: '2026-10-12 09:41', stopped: false }))
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏰ 09:41'])
  expect([rung.chimes, rung.notes, rung.toasts]).toEqual([0, [], []])
})

test('stop is bold green, like Done, beside the yellow alarm line', { options: { pane: 'pixel-clock', alarm: '9:41' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  store(on)
  bell(on)
  await intoTheMinute($, on, time)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const stop = (await pane.find({ type: 'Text', text: 'stop' }))?.props
  expect([stop?.color, stop?.bold]).toEqual(['success', true])
  expect((await pane.find({ type: 'Text', text: '⏰ 09:41' }))?.props.color).toBe('warning')
})

test('an agent alarm at 1:30 with no am or pm rings at the next 1:30; 13:30 and am/pm are taken as said', async ($, on) => {
  // NOW is 09:41.
  host(on, [])
  store(on)
  await $.session.start(START)
  const alarm = async (at: string) => ((await $.tool.call({ tool: 'mcp__modboard__board_alarm', note: 'n', at } as any)) as any).result
  expect(await alarm('1:30')).toBe('the alarm rings once at 13:30: n')
  expect(await alarm('9:30')).toBe('the alarm rings once at 21:30: n')
  expect(await alarm('10:00')).toBe('the alarm rings once at 10:00: n')
  expect(await alarm('12:15')).toBe('the alarm rings once at 12:15: n')
  expect(await alarm('13:30')).toBe('the alarm rings once at 13:30: n')
  expect(await alarm('1:30am')).toBe('the alarm rings once at 01:30: n')
  expect(await alarm('01:30')).toBe('the alarm rings once at 01:30: n')
})

test('the alarm sits third in the column beside the digits, and a note that only repeats the time is left out', { options: { pane: 'pixel-clock', location: 'Bengaluru' } } as any, async ($, on) => {
  host(on, [])
  store(on, { reminders: [{ at: '14:00', note: 'Alarm set for 2 PM' }] })
  openMeteo(on)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await under(pane)).slice(4)).toEqual(['☀ 18°', 'Bengaluru', 'Clear · High 24°', '⏰ 14:00', 'clear'])
  // Narrow, the column goes under the digits.
  await pane.unmount()
  const narrow = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 30 } } as any)
  expect((await under(narrow)).slice(4)).toEqual(['☀ 18°', 'Bengaluru', 'Clear · High 24°', '⏰ 14:00', 'clear'])
})

test('a note that says more than the time stays', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  store(on, { reminders: [{ at: '14:00', note: 'check the deploy' }] })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await under(pane)).slice(4)).toEqual(['set city', '⏰ 14:00 · check the deploy', 'clear'])
})

test('clear beside the alarm clears that one on the shared list, and the next takes its place', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  const file: SharedAlarmsFile = { times: ['18:00'], once: [{ at: '14:00', note: 'check the deploy', due: NOW + 4 * 60 * 60_000 }], active: null, rang: null }
  const calls = host(on, [], { alarmsFile: file })
  store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain('⏰ 14:00 · check the deploy · 2 set')
  expect((await exactly(pane, 'clear'))?.color).toBe('#4F86B8')
  await pane.press({ key: 'alarm-clear' })
  await settle()
  expect(calls).toContainEqual(expect.arrayContaining(['alarm', 'off', '14:00']))
  expect(toasts).toEqual(['Alarm at 14:00 cleared.'])
  expect(await texts(pane)).toContain('⏰ 18:00')
  await pane.press({ key: 'alarm-clear' })
  await settle()
  expect(file).toMatchObject({ times: [], once: [] })
  expect(await texts(pane)).toContain('set alarm')
  expect(await texts(pane)).not.toContain('clear')
})

test('set city asks where you are; pressed again on its name, Esc leaves it as it is', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  openMeteo(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  const answers: (string | undefined)[] = ['Bengaluru', undefined]
  on('tool.call', { tool: 'AskUserQuestion' } as any, (_$, e: any) => {
    const answer = answers.shift()
    if (answer === undefined) throw new Error('dismissed')
    return { result: { questions: e.questions, answers: { [e.questions[0].question]: answer } } } as any
  })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'city-set' })
  await settle()
  expect((await under(pane)).slice(4, 7)).toEqual(['☀ 18°', 'Bengaluru', 'Clear · High 24°'])
  await pane.press({ key: 'city-set' })
  await settle()
  expect(await texts(pane)).toContain('Bengaluru')
  expect(toasts.at(-1)).toBe('Weather stays at Bengaluru.')
})

test("a new city that can't be read yet never shows the old one's weather", { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  const weatherAt = { now: { weather: 'Oslo', latitude: 59.9, longitude: 10.7 } as any }
  host(on, [], { weatherAt })
  store(on, { location: { latitude: 52.5, longitude: 13.4, name: 'Berlin' }, weather: { from: '52.5,13.4|false', reading: { temp: 21, high: 26, code: 61, place: 'Berlin', at: NOW } } })
  openMeteo(on, { down: true })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await under(pane)).slice(4)).toEqual(['no weather yet', 'set alarm'])
})

// The logo's orange (CAP in hooks/blocks/board.tsx).
const CAP_COLOR = '#F27238'
const ORDER = { options: { band: 'summary,board', pane: 'work,usage,compact,pixel-clock' } } as any
const openOrder = async ($: any, on: On) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'tab-order' })
  return pane
}
// The names in order, as typed in settings; the rows show them capitalised.
// Each row is its number, then its name, in two fixed-width boxes.
const order = async (pane: any) => ((await texts(pane)) as string[]).flatMap((t, i, all) => (/^\d+$/.test(t) ? [all[i + 1]!.toLowerCase()] : []))

test('a ticked block lands in its usual place, one that has none goes last, and the others keep their order', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [])
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  for (const [was, tick, now] of [
    // Tasks is first in a new panel, so it goes on top of any order.
    ['compact,usage,todo,project,agents,pixel-clock', 'work', 'work,compact,usage,todo,project,agents,pixel-clock'],
    ['agents,pixel-clock', 'work', 'work,agents,pixel-clock'],
    // The task file: after Project, wherever that is; without it, after Tasks.
    ['compact,usage,agents,project,work', 'todo', 'compact,usage,agents,project,todo,work'],
    ['agents,work,pixel-clock', 'todo', 'agents,work,todo,pixel-clock'],
    // A bar goes beside the other one, so Limits stays where it is.
    ['usage,work,todo', 'compact', 'compact,usage,work,todo'],
    ['compact,work,todo', 'usage', 'compact,usage,work,todo'],
    ['work,agents', 'usage', 'work,usage,agents'],
    ['work,compact', 'agents', 'work,compact,agents'],
    ['', 'todo', 'todo'],
  ] as const) {
    kept.set('paneBlocks', { from: 'work,project,todo,compact,usage', blocks: was ? was.split(',') : [] })
    await $.session.start(START)
    const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
    await band.press({ key: 'blocks' })
    await band.unmount()
    const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
    if (!(await pane.find({ key: `pick-${tick}` }))) await pane.press({ key: 'fold-limits' })
    await pane.press({ key: `pick-${tick}` })
    await settle()
    await pane.unmount()
    expect(`${was} + ${tick}: ${(kept.get('paneBlocks') as any).blocks}`).toBe(`${was} + ${tick}: ${now}`)
  }
})

test('the list has two tabs: Blocks ticks, Order lists the ticked blocks numbered, in the board order', ORDER, async ($, on) => {
  host(on, [])
  store(on)
  const pane = await openOrder($, on)
  // Each tab carries its own underline: blank under Blocks, ━ under Order.
  expect(((await texts(pane)) as string[]).slice(1, 7)).toEqual(['Blocks', ' ', 'Order', '━━━━━', 'Look', ' '])
  // The two bars are one row, as the pane draws them under one Limits heading.
  expect(await order(pane)).toEqual(['tasks', 'limits', 'clock'])
  const rows = (await texts(pane)) as string[]
  expect(rows[rows.indexOf('2') + 1]).toBe('Limits')
  // No ▲ on the first, no ▼ on the last; nothing else to press but the arrows.
  for (const [key, there] of [['up-work', false], ['down-work', true], ['up-pixel-clock', true], ['down-pixel-clock', false], ['top-compact', false], ['bottom-usage', false]] as const)
    expect(!!(await pane.find({ key }))).toBe(there)
  await pane.press({ key: 'tab-blocks' })
  expect(((await texts(pane)) as string[]).slice(1, 7)).toEqual(['Blocks', '━━━━━━', 'Order', ' ', 'Look', ' '])
  expect(await pane.find({ key: 'pick-agents' })).toBeTruthy()
})

test('▲ and ▼ move a block a place; the board follows and the order is kept; the moved row lights up', ORDER, async ($, on) => {
  host(on, [])
  const kept = store(on)
  let pass = () => {}
  on('clock.sleep', () => new Promise(resolve => (pass = () => resolve({ value: undefined }))) as any)
  const pane = await openOrder($, on)
  const row = async (start: string) => ((await pane.findAll({ type: 'Text' })) as any[]).find(t => t.text.startsWith(start))
  const pressed = pane.press({ key: 'up-pixel-clock' })
  await settle()
  expect(await order(pane)).toEqual(['tasks', 'clock', 'limits'])
  expect((await row('Clock'))?.props.color).toBe(CAP_COLOR)
  pass()
  await pressed
  expect((await row('Clock'))?.props.color).toBeUndefined()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'pixel-clock', 'usage', 'compact'])
  const p1 = pane.press({ key: 'up-pixel-clock' }); await settle(); pass(); await p1
  expect(await order(pane)).toEqual(['clock', 'tasks', 'limits'])
  const p2 = pane.press({ key: 'down-work' }); await settle(); pass(); await p2
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['pixel-clock', 'usage', 'compact', 'work'])
  // The bars move as one.
  const p3 = pane.press({ key: 'up-limits' }); await settle(); pass(); await p3
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['usage', 'compact', 'pixel-clock', 'work'])
  await (await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)).press({ key: 'board' })
  expect(await pane.find({ key: 'tab-order' })).toBeFalsy()
})

test('bars apart in the order are one limits row, where the first sits, as the pane draws them', { options: { band: 'summary,board', pane: 'work,usage,todo,checks,compact,agents' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  const pane = await openOrder($, on)
  expect(await order(pane)).toEqual(['tasks', 'limits', 'from task.md', 'project', 'agents'])
})

test('every row shows ▲ and ▼; the first row\'s ▲ and the last row\'s ▼ are grey and do nothing', ORDER, async ($, on) => {
  host(on, [])
  store(on)
  const pane = await openOrder($, on)
  const arrows = ((await pane.findAll({ type: 'Text' })) as any[]).filter(t => /^\[ [▲▼] \]$/.test(t.text))
  expect(arrows).toHaveLength(6)
  expect(arrows.filter(t => t.props.dimColor).map(t => t.text)).toEqual(['[ ▲ ]', '[ ▼ ]'])
  expect(await pane.find({ key: 'up-work' })).toBeFalsy()
  expect(await pane.find({ key: 'down-pixel-clock' })).toBeFalsy()
  // Centred with as much room each side, so grey and orange sit in one column.
  const boxes = ((await pane.findAll({ type: 'Box' })) as any[]).filter(b => String(b.key ?? b.props.key ?? '').startsWith('arrow-'))
  expect(boxes.length).toBe(arrows.length)
  for (const b of boxes) expect((b.props.width - '[ ▲ ]'.length) % 2).toBe(0)
})

test('every ▲ and every ▼ moves its block one place, on the terminal and the desktop app; grey ones do nothing', ORDER, async ($, on) => {
  host(on, [])
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.sleep', () => ({ value: undefined }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const start = ['work', 'usage', 'compact', 'pixel-clock']
  // The Order rows: the bars are one, `limits`.
  const BARS = ['usage', 'compact']
  const rows = (names: string[]) => names.filter(n => !BARS.includes(n) || n === names.find(m => BARS.includes(m))).map(n => (BARS.includes(n) ? 'limits' : n))
  const flat = (keys: string[]) => keys.flatMap(k => (k === 'limits' ? BARS : [k]))
  for (const surface of ['terminal', 'desktop'] as const) {
    const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
    await pane.press({ key: 'tab-order' })
    const now = () => (kept.get('paneBlocks') as any)?.blocks ?? start
    for (let at = 0; at < rows(start).length; at++) {
      for (const by of [-1, 1] as const) {
        const before = [...now()]
        const keys = rows(before)
        const name = keys[at]!
        const key = `${by < 0 ? 'up' : 'down'}-${name}`
        const to = at + by
        if (to < 0 || to >= keys.length) {
          // The grey arrow: nothing to press, nothing changes.
          expect(await pane.find({ key })).toBeFalsy()
          continue
        }
        await pane.press({ key })
        const want = [...keys]
        want[at] = keys[to]!
        want[to] = name
        expect(now()).toEqual(flat(want))
        // And back, so each row is tried from its own place.
        await pane.press({ key: `${by < 0 ? 'down' : 'up'}-${name}` })
        expect(now()).toEqual(before)
      }
    }
    await pane.unmount()
  }
})

test('at the right of the tabs, in grey, what was saved: on, off, order changed; nothing when nothing changed', ORDER, async ($, on) => {
  host(on, [])
  store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  asks(on, undefined)
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const note = async () => ((await pane.findAll({ type: 'Text' })) as any[]).find(t => t.text.startsWith('saved'))
  expect(await note()).toBeUndefined()
  await pane.press({ key: 'pick-agents' })
  await pane.press({ key: 'fold-limits' })
  await pane.press({ key: 'pick-usage' })
  expect((await note())?.text).toBe('saved · Agents on, Plan off')
  // Grey: yellow is for what needs you.
  expect([(await note())?.props.color, (await note())?.props.dimColor]).toEqual([undefined, true])
  // Each tab says only what was changed on it.
  await pane.press({ key: 'tab-order' })
  expect(await note()).toBeUndefined()
  await pane.press({ key: 'up-pixel-clock' })
  expect((await note())?.text).toBe('saved · order changed')
  // Moved back, or ticked back: nothing to say.
  await pane.press({ key: 'down-pixel-clock' })
  expect(await note()).toBeUndefined()
  await pane.press({ key: 'tab-blocks' })
  await pane.press({ key: 'pick-agents' })
  expect((await note())?.text).toBe('saved · Agents off')
  await pane.press({ key: 'pick-agents' })
  expect(await note()).toBeUndefined()
  await band.press({ key: 'board' })
  await settle()
  // modBOARD shows the board; no corner notification.
  expect(toasts.filter(t => t.startsWith('board:'))).toEqual([])
})

test('order changed is about the rows you see: moved and moved back says nothing, and a tab opened again starts afresh', { options: { band: 'summary,board', pane: 'compact,work,usage,agents' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const note = async () => ((await pane.findAll({ type: 'Text' })) as any[]).find(t => t.text.startsWith('saved'))?.text
  await pane.press({ key: 'tab-order' })
  // The bars, apart in the saved list, are one Limits row: a move puts them
  // side by side there, which is no change to the rows.
  expect(await order(pane)).toEqual(['limits', 'tasks', 'agents'])
  await pane.press({ key: 'down-limits' })
  expect(await note()).toBe('saved · order changed')
  await pane.press({ key: 'up-limits' })
  expect(await order(pane)).toEqual(['limits', 'tasks', 'agents'])
  expect(await note()).toBeUndefined()
  // Said once: gone when you leave the tab and come back.
  await pane.press({ key: 'down-limits' })
  expect(await note()).toBe('saved · order changed')
  await pane.press({ key: 'tab-blocks' })
  expect(await note()).toBeUndefined()
  await pane.press({ key: 'tab-order' })
  expect(await note()).toBeUndefined()
})

test('the note leaves by itself after the last change, and the next one says only what is new', ORDER, async ($, on) => {
  host(on, [])
  store(on)
  const passes: (() => void)[] = []
  on('clock.sleep', () => new Promise(resolve => passes.push(() => resolve({ value: undefined }))) as any)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const note = async () => ((await pane.findAll({ type: 'Text' })) as any[]).find(t => t.text.startsWith('saved'))?.text
  passes.length = 0
  await pane.press({ key: 'pick-agents' })
  await settle()
  await pane.press({ key: 'fold-limits' })
  await pane.press({ key: 'pick-usage' })
  await settle()
  expect(passes).toHaveLength(2)
  // The first change's time is up, but another came since: the note stays.
  passes[0]!()
  await settle()
  expect(await note()).toBe('saved · Agents on, Plan off')
  passes[1]!()
  await settle()
  expect(await note()).toBeUndefined()
  await pane.press({ key: 'pick-usage' })
  expect(await note()).toBe('saved · Plan on')
  // On Order it leaves the same way; the order itself stays.
  await pane.press({ key: 'tab-order' })
  await pane.press({ key: 'up-pixel-clock' })
  await settle()
  expect(await note()).toBe('saved · order changed')
  const moved = await order(pane)
  for (const pass of passes) pass()
  await settle()
  expect(await note()).toBeUndefined()
  expect(await order(pane)).toEqual(moved)
})

test('the clock has a Clock heading that folds to one line: the time, the weather and the alarm', { options: { pane: 'pixel-clock', location: 'Bengaluru' } } as any, async ($, on) => {
  host(on, [])
  store(on, { reminders: [{ at: '14:00', note: 'check the deploy' }] })
  openMeteo(on)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await label(pane, 'group-clock')).toBe('▾ Clock')
  await pane.press({ key: 'group-clock' })
  expect(await under(pane)).toEqual(['▸ Clock', ' · 09:41 · ☀ 18° · ⏰ 14:00 · check the deploy', ' · ', '09:41', ' · ', '☀ 18°', ' · ', '⏰ 14:00 · check the deploy'])
  // The time is plain, the rest grey.
  const drawn = async (text: string) => {
    const p = await exactly(pane, text)
    return [p?.color, !!p?.dimColor]
  }
  expect(await drawn('09:41')).toEqual([undefined, false])
  expect(await drawn('☀ 18°')).toEqual([undefined, true])
  await pane.press({ key: 'group-clock' })
  expect((await under(pane))[1]).toBe('█▀█ █▀█   █ █ ▀█ ')
})

test('a tool call still running renews the claims with each presence ping, so it cannot outlast the lease', async ($, on) => {
  const calls = host(on, [{ ...task('T-001', 'claimed', 'claude 1'), claim: { owner: 'claude 1', since: '', expiresAt: inMinutes(14) } }])
  let ping = async () => {}
  on('clock.every', (_$, e: any) => (e.ms === 60_000 ? new Promise(resolve => (ping = async () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  // A Bash call that runs for a long time: it ends only when the test says.
  let finish = () => {}
  on('tool.call', { tool: 'Bash' } as any, () => new Promise(resolve => (finish = () => resolve({ result: 'done' } as any))) as any)
  await $.session.start(START)
  const beats = () => calls.filter(argv => argv[2] === 'heartbeat').length
  const call = $.tool.call({ tool: 'Bash', command: 'npm test' } as any)
  await new Promise(resolve => setTimeout(resolve, 20))
  const before = beats()
  await ping()
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(beats()).toBe(before + 1)
  finish()
  await call
})

test('a one-off alarm whose minute was slept through rings when the session sees it; one an hour late is told as missed', { options: { band: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  // NOW reads 09:41. One due 10 minutes ago (the minute was slept through),
  // one due two hours ago (missed), one still to come.
  const kept = store(on, {
    reminders: [
      { at: '09:31', note: 'slept through', due: NOW - 10 * 60_000 },
      { at: '07:41', note: 'long gone', due: NOW - 120 * 60_000 },
      { at: '18:00', note: 'standup', due: NOW + 60 * 60_000 },
    ],
  })
  const rung = bell(on)
  await $.session.start(START)
  await settle()
  expect(rung.notes).toEqual(['slept through'])
  expect(rung.toasts.some((t: string) => t.includes('missed: 07:41 · long gone'))).toBe(true)
  expect((kept.get('reminders') as any).map((r: any) => r.note)).toEqual(['standup'])
})

test('the done group shows the newest five, each with when, then as many more as it says, in the panel', async ($, on) => {
  const done = Array.from({ length: 35 }, (_, i) => ({ ...task(`T-${String(i + 1).padStart(3, '0')}`, 'done'), notes: [{ at: new Date(NOW - (35 - i) * 60_000).toISOString(), by: 'codex', text: 'VERIFIED: ok' }] }))
  const calls = host(on, done)
  store(on, {})
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const now = async () => {
    const all = await texts(pane)
    return [all.filter((t: string) => t.startsWith('title of')).length, ...all.filter((t: string) => / more$|^show less$/.test(t))]
  }
  await pane.press({ key: 'group-done' })
  const shown = await texts(pane)
  expect(shown).toContain(' · 35')
  expect(shown).toContain('title of T-035')
  expect(shown).toContain('title of T-031')
  expect(shown).not.toContain('title of T-030')
  expect(shown).toContain(' · 5 m')
  expect(await now()).toEqual([5, '… 30 more'])
  expect((await exactly(pane, '… 30 more'))?.color).toBe('#4F86B8')
  await pane.press({ key: 'done-more' })
  expect(await now()).toEqual([35, 'show less'])
  await pane.press({ key: 'done-less' })
  expect(await now()).toEqual([5, '… 30 more'])
  // Folded and opened again, it is short again.
  await pane.press({ key: 'done-more' })
  await pane.press({ key: 'group-done' })
  await pane.press({ key: 'group-done' })
  expect(await now()).toEqual([5, '… 30 more'])
  // It never leaves for the browser.
  expect(calls.filter(argv => argv[2] === 'open')).toEqual([])
})

// Every blue link in a drawn tree, by its button's key, and whether it has the
// space the desktop's pill needs, taken back outside it so its words stay put.
const blueLinks = (at: any, up: any[] = []): [string, boolean][] => {
  if (!at?.type) return []
  const button = up.findLast(u => u.type === 'Button')
  if (at.type === 'Text' && at.props?.color === '#4F86B8' && button) return [[button.props.key, up.at(-1).props?.paddingX === 1 && up[up.indexOf(button) - 1]?.props?.marginX === -1]]
  return (at.children ?? []).flatMap((k: any) => blueLinks(k, [...up, at]))
}

test('every blue link has room for the pill on the desktop, and none changes in a terminal', { options: { pane: 'work,todo,pixel-clock,timer,context' } } as any, async ($, on) => {
  const where = { worktree: '/code/app-login', branch: 'login', commit: '4f2a9c1', dirty: false }
  host(on, [task('T-001', 'todo'), { ...task('T-002', 'todo'), notes: [{ at: inMinutes(-9), by: 'codex', text: 'HANDOFF: a; b', where } as any] }], {
    taskfile: { file: 'task.md', items: [{ text: 'Later', done: false, section: '', depth: 0, priority: 1 }] },
  })
  await $.session.start(START)
  const first = await $.ui.mount({ plugin: 'modboard', surface: 'desktop', ...PANE } as any)
  await first.press({ key: 'taskfile' })
  await first.press({ key: 'group-not-started' })
  await first.press({ key: 'task-T-002' }).catch(() => {})
  const links = blueLinks(await first.drawn())
  await first.unmount()
  const keys = links.map(([key]) => key)
  for (const key of ['open-browser', 'take-T-001', 'copy-T-002', 'todo-start-0', 'alarm-set', 'timer-other']) expect(keys).toContain(key)
  expect(links.filter(([, roomy]) => !roomy)).toEqual([])
  const terminal = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const plain = blueLinks(await terminal.drawn())
  expect(plain.map(([key]) => key)).toEqual(keys)
  expect(JSON.stringify(await terminal.drawn())).not.toContain('"marginX":-1')
  await terminal.unmount()
})

test('with hundreds done, a press opens 50, and says so', async ($, on) => {
  host(on, Array.from({ length: 120 }, (_, i) => task(`T-${String(i + 1).padStart(3, '0')}`, 'done')))
  store(on, {})
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const now = async () => {
    const all = await texts(pane)
    return [all.filter((t: string) => t.startsWith('title of')).length, ...all.filter((t: string) => / more$|^show less$/.test(t))]
  }
  await pane.press({ key: 'group-done' })
  const seen = [await now()]
  for (let i = 0; i < 3; i++) {
    await pane.press({ key: 'done-more' })
    seen.push(await now())
  }
  await pane.press({ key: 'done-less' })
  await pane.press({ key: 'done-more' })
  // Under the pointer one link underlines, not its neighbour too.
  const lit = (at: any, box = ''): string[] => {
    if (!at?.type) return []
    const here = at.type === 'Box' && at.props?.key ? at.props.key : box
    return [...(at.hover ? [here] : []), ...(at.children ?? []).flatMap((k: any) => lit(k, here))]
  }
  const boxes = lit(await pane.drawn())
  expect(boxes).toEqual(expect.arrayContaining(['open-browser-box', 'done-more-box', 'done-less-box']))
  expect(new Set(boxes).size).toBe(boxes.length)
  await pane.unmount()
  // The desktop app marks it with a pill of its own: no line as well, and a
  // gap parts the two, as the pill would touch a dot.
  const app = await $.ui.mount({ plugin: 'modboard', surface: 'desktop', ...PANE } as any)
  const drawn = await app.drawn()
  expect(lit(drawn)).toEqual([])
  const row = (at: any): any => at?.children?.some((k: any) => k?.props?.key === 'done-less-box') ? at : at?.children?.map(row).find(Boolean)
  expect(row(drawn).props).toMatchObject({ paddingLeft: 2, columnGap: 3 })
  expect(JSON.stringify(row(drawn))).not.toContain('·')
  await app.unmount()
  expect(seen).toEqual([[5, '… 50 more'], [55, '… 50 more', 'show less'], [105, '… 15 more', 'show less'], [120, 'show less']])
})

test('a storage block the board may not run is named in words, not JSON, in the toast and the pane', async ($, on) => {
  host(on, [], { untrusted: true })
  const rung = bell(on)
  await $.session.start(START)
  const toast = rung.toasts.find(t => t.includes('only runs blocks you installed'))
  expect(toast).toBe('board: storage block "./cloned.mjs" is a file in this project, and modBOARD only runs blocks you installed yourself: read it, then run board block add at a terminal. The block: /repo/.modboard/cloned.mjs, named in /repo/.modboard/config.json')
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(ui)) as string[]
  // A heading, the reason in words, then the files on rows of their own.
  const at = shown.indexOf('board not updating')
  expect(shown[at + 1]).toBe('storage block "./cloned.mjs" is a file in this project, and modBOARD only runs blocks you installed yourself: read it, then run board block add at a terminal.')
  expect(shown.slice(at + 2, at + 6)).toEqual(['block', '/repo/.modboard/cloned.mjs', 'config', '/repo/.modboard/config.json'])
  expect(shown.some(t => t.includes('{"error"'))).toBe(false)
  // The reason wraps, never cut: it says what to do.
  const line = await ui.find({ type: 'Text', text: `storage block "./cloned.mjs" is a file in this project, and modBOARD only runs blocks you installed yourself: read it, then run board block add at a terminal.` })
  expect(line?.props.wrap).toBeUndefined()
})

test('the board error sits under the title, once, wherever Tasks is in the order', async ($, on) => {
  const broken = { now: true }
  host(on, [task('T-001', 'todo')], { broken })
  const kept = store(on)
  await $.session.start(START)
  const ERROR = 'board not updating'
  const first = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  let shown = (await texts(first)) as string[]
  await first.unmount()
  // modBOARD · claude 1, then the error, then the tasks.
  expect(shown.indexOf('modBOARD')).toBeLessThan(shown.indexOf(ERROR))
  expect(shown.indexOf(ERROR)).toBeLessThan(shown.indexOf('title of T-001') < 0 ? Infinity : shown.indexOf('title of T-001'))
  expect(shown.filter(t => t === ERROR).length).toBe(1)

  // Tasks moved below the bars: the title stays first, then the error, once.
  kept.set('paneBlocks', { from: 'work,todo,compact,usage', blocks: ['compact', 'usage', 'work'] })
  await $.session.start(START)
  shown = (await texts(await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any))) as string[]
  expect(shown[0]).toBe('modBOARD')
  expect(shown.indexOf(ERROR)).toBe(shown.findIndex(t => t.endsWith('browser ›')) + 1)
  expect(shown.filter(t => t === ERROR).length).toBe(1)
})

for (const surface of ['terminal', 'desktop'] as const)
  test(`the title, then what needs you, stay on top wherever Tasks is in the order: ${surface}`, { options: {} } as any, async ($, on) => {
    host(on, [{ ...task('T-005', 'todo'), notes: [{ by: 'claude 2', at: '2026-01-01T00:00:00.000Z', text: 'HANDOFF: halfway' }] }])
    const kept = store(on)
    for (const blocks of [['work', 'compact', 'agents'], ['compact', 'work', 'agents'], ['compact', 'agents', 'work'], ['compact', 'agents']]) {
      kept.set('paneBlocks', { from: 'work,todo,compact,usage', blocks })
      await $.session.start({ ...START, surface })
      const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
      const shown = (await texts(pane)) as string[]
      await pane.unmount()
      const said = blocks.join()
      expect([said, shown[0], shown.filter(t => t === 'modBOARD').length]).toEqual([said, 'modBOARD', 1])
      expect([said, shown.indexOf('Needs you'), shown.filter(t => t === 'Needs you').length]).toEqual([said, shown.findIndex(t => t.endsWith('browser ›')) + 1, 1])
    }
  })

test('a board that cannot be read is not called empty', { options: {} } as any, async ($, on) => {
  host(on, [], { untrusted: true })
  bell(on)
  await $.session.start(START)
  const shown = (await texts(await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any))) as string[]
  expect(shown).toContain('board not updating')
  expect(shown.some(t => t.startsWith('Give your agents'))).toBe(false)
})

// A session whose folder was deleted can't run the board at all: the pane
// says the folder is gone, not that node is missing. With the folder there,
// node is the likely cause.
test("a board that can't run says the session's folder is gone when it is", { options: {} } as any, async ($, on) => {
  let folderThere = false
  on('fs.stat', (_$, e: any) => (folderThere && e.path === '/repo' ? { value: { kind: 'dir', size: 0, mtimeMs: 1, isLink: false } } : Promise.reject(new Error('ENOENT'))) as any)
  host(on, [], { unrunnable: { now: true } })
  bell(on)
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const gone = ((await texts(pane)) as string[]).join(' ')
  expect(gone).toContain("this session's folder no longer exists (/repo)")
  expect(gone).not.toContain('is node on PATH')
  folderThere = true
  await $.session.start(START)
  const back = ((await texts(pane)) as string[]).join(' ')
  expect(back).toContain('is node on PATH')
})

test('a long path in the board error is cut from the start to fit the pane', async ($, on) => {
  host(on, [], { untrusted: true })
  bell(on)
  await $.session.start(START)
  expect(splitProblem('cannot read it')).toEqual({ message: 'cannot read it', files: [] })
  expect(splitProblem('storage block "x" isn\'t installed: ask. Named in /r/.modboard/config.json')).toEqual({ message: 'storage block "x" isn\'t installed: ask.', files: [['config', '/r/.modboard/config.json']] })
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 30 } } as any)
  const shown = (await texts(ui)) as string[]
  const path = shown[shown.indexOf('block') + 1]!
  expect(path.startsWith('…')).toBe(true)
  expect(path.endsWith('cloned.mjs')).toBe(true)
})

test('the board error rows copy their file paths, like a handoff path; nothing offers to approve the code', async ($, on) => {
  host(on, [], { untrusted: true })
  on('ui.toast', () => ({ value: undefined }))
  const copies: string[] = []
  on('ui.copy', (_$, e: any) => {
    copies.push(e.text)
    return { value: { isCopied: true } }
  })
  let pass = () => {}
  on('clock.sleep', () => new Promise(resolve => (pass = () => resolve({ value: undefined }))) as any)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE, props: { ...PANE.props, bodyColumns: 100 } } as any)
  expect(await ui.find({ key: 'copy-problem-run' })).toBeFalsy()
  const pressed = ui.press({ key: 'copy-problem-config' })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(copies).toEqual(['/repo/.modboard/config.json'])
  expect(await texts(ui)).toContain('✓ copied')
  pass()
  await pressed
  const second = ui.press({ key: 'copy-problem-block' })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(copies.at(-1)).toBe('/repo/.modboard/cloned.mjs')
  pass()
  await second
  await ui.unmount()
})

// Ready-made blocks: the registry entry a host reports.
const readyDef = (id: string, enabled = false, about = `about ${id}`) => ({ id, title: id, about, needs: ['git'], every: 10_000, timeout: 5_000, source: 'built-in', enabled })

test('ready-made blocks are listed on the Blocks tab; a tick turns one on, puts Checks on the pane and shows its line', { options: { band: 'summary,board', pane: 'work' } } as any, async ($, on) => {
  const calls = host(on, [], { ready: { list: [readyDef('branch', false, 'current git branch'), readyDef('ci', false, 'latest GitHub Actions run')], values: { ci: { id: 'ci', state: 'ok', text: 'success · CI · 2 min ago' } } } })
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await settle()
  // Nothing is on, so nothing has run.
  expect(calls.filter(argv => argv[2] === 'blocks' && argv[3] === 'run')).toEqual([])
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // Project opened: the ready-made blocks, all off.
  await pane.press({ key: 'fold-project' })
  const shown = (await texts(pane)) as string[]
  expect(shown[shown.indexOf('[ ] CI') + 1]).toBe('latest GitHub Actions run')
  await pane.press({ key: 'pick-ready-ci' })
  await settle()
  expect(calls.some(argv => argv[2] === 'blocks' && argv[3] === 'on' && argv[4] === 'ci')).toBe(true)
  expect(calls.some(argv => argv[2] === 'blocks' && argv[3] === 'run' && argv[4] === 'ci')).toBe(true)
  expect(calls.some(argv => argv[2] === 'blocks' && argv[3] === 'run' && argv[4] === 'branch')).toBe(false)
  expect(((await texts(pane)) as string[]).some(t => t.startsWith('[x] CI'))).toBe(true)
  expect((kept.get('paneBlocks') as any).blocks).toContain('project')
  // The note names the block, not the group it brought.
  expect(((await texts(pane)) as string[]).find(t => t.startsWith('saved'))).toBe('saved · CI on, here and on the page')
  // The board shows it under Project, green for a success: that word alone.
  await band.press({ key: 'board' })
  expect((await exactly(pane, 'passed'))?.color).toBe('success')
  expect((await exactly(pane, '2 min ago'))?.dimColor).toBe(true)
})

test('a ready block that needs something says so in yellow; a run still going is never started twice', { options: { pane: 'checks' } } as any, async ($, on) => {
  const calls = host(on, [], { ready: { list: [readyDef('prs', true), readyDef('ci', true)], values: { prs: { id: 'prs', state: 'auth', text: 'gh not signed in · run gh auth login' } }, hang: new Set(['ci']) } })
  let tick = async () => {}
  on('clock.every', (_$, e: any) => (e.ms === 5_000 ? new Promise(resolve => (tick = async () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await exactly(pane, 'gh not signed in · run gh auth login'))?.color).toBe('warning')
  // ci hangs: its line waits, prs still shows, and ci isn't started again.
  expect(await texts(pane)).toContain('waiting for its first run')
  await tick()
  await settle()
  expect(calls.filter(argv => argv[2] === 'blocks' && argv[3] === 'run' && argv[4] === 'ci').length).toBe(1)
})

test('a command block of your own named like a ready-made one wins, and the ready-made one is left out', { options: { blocks: '{"ci": "echo mine"}', pane: 'checks' } } as any, async ($, on) => {
  const calls = host(on, [], { ready: { list: [readyDef('ci', true), readyDef('branch', true)] } })
  await $.session.start(START)
  await settle()
  expect(calls.filter(argv => argv[2] === 'blocks' && argv[3] === 'run').map(argv => argv[4])).toEqual(['branch'])
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain('mine')
})

test('a ready-made block the pane has its own block for (todo, weather, context) never runs or shows under Project', { options: { pane: 'checks' } } as any, async ($, on) => {
  const calls = host(on, [], { ready: { list: [readyDef('todo', true), readyDef('weather', true), readyDef('context', true), readyDef('branch', true)] } })
  await $.session.start(START)
  await settle()
  expect(calls.filter(argv => argv[2] === 'blocks' && argv[3] === 'run').map(argv => argv[4])).toEqual(['branch'])
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = await texts(pane)
  for (const id of ['todo', 'weather', 'context']) expect(shown).not.toContain(id)
})

test('check lines are grey unless their colour says something: nothing under Checks is pressed', { options: { blocks: '{"mine": "echo hello"}', pane: 'checks' } } as any, async ($, on) => {
  host(on, [], { ready: { list: [readyDef('branch', true), readyDef('ci', true)], values: { branch: { id: 'branch', state: 'ok', text: 'main' }, ci: { id: 'ci', state: 'ok', text: 'success · CI · 1 min ago' } } } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  for (const text of ['main', 'hello']) expect((await exactly(pane, text))?.dimColor).toBe(true)
  const ci = await exactly(pane, 'passed')
  expect([ci?.color, ci?.dimColor]).toEqual(['success', false])
})

test('Project colours the result, never a name: open and folded', { options: { pane: 'project' } } as any, async ($, on) => {
  const ids = ['branch', 'changes', 'ci', 'prs', 'tests']
  const say = (texts: string[]) => Object.fromEntries(ids.map((id, i) => [id, { id, state: 'ok', text: texts[i]! }]))
  const values: Record<string, any> = say(['fix-failing-login', '73 modified · 15 untracked', 'success · Broken links · 2 d ago', '2 open · 1 to review', 'npm run test:errors passed (reported) · 3 h ago · T-004'])
  host(on, [], { ready: { list: ids.map(id => readyDef(id, true)), values } })
  let tick = async () => {}
  on('clock.every', (_$, e: any) => (e.ms === 5_000 ? new Promise(resolve => (tick = async () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const colours = async (...said: string[]) => Promise.all(said.map(async t => (await exactly(pane, t))?.color))
  const shown = (await texts(pane)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['Branch', 'Changes', 'CI', 'PRs', 'Tests']))
  expect(await colours('fix-failing-login', 'Broken links', 'npm run test:errors', '2 open')).toEqual([undefined, undefined, undefined, undefined])
  expect(await colours('passed', '1 to review', 'passed (reported)')).toEqual(['success', 'warning', 'success'])
  await pane.press({ key: 'group-checks' })
  const line = async () => ((await texts(pane)) as string[]).filter(t => t !== ' · ').slice(((await texts(pane)) as string[]).filter(t => t !== ' · ').indexOf('▸ Project') + 1)
  expect(await line()).toEqual(['on fix-failing-login', '88 changes', 'CI passed', '1 PR to review', 'tests passed'])
  expect(await colours('on fix-failing-login', 'CI passed', '1 PR to review', 'tests passed')).toEqual([undefined, 'success', 'warning', 'success'])
})

for (const [text, word, color] of [
  ['failure · CI · 1 h ago', 'failed', 'error'],
  ['timed_out · CI · 1 h ago', 'timed out', 'error'],
  ['startup_failure · CI · 1 h ago', 'failed to start', 'error'],
  ['action_required · CI · 1 h ago', 'action required', 'error'],
  ['cancelled · CI · 1 h ago', 'cancelled', undefined],
  ['running · CI · 1 min ago', 'running', undefined],
] as const)
  test(`a CI run that says ${text.split(' ')[0]} reads "${word}"`, { options: { pane: 'project' } } as any, async ($, on) => {
    host(on, [], { ready: { list: [readyDef('ci', true)], values: { ci: { id: 'ci', state: 'ok', text } } } })
    await $.session.start(START)
    await settle()
    const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
    expect((await exactly(pane, word))?.color).toBe(color)
    await pane.press({ key: 'group-checks' })
    expect((await exactly(pane, `CI ${word}`))?.color).toBe(color)
  })

test('folded, a pull request with changes requested is red, and a block that broke says so', { options: { pane: 'project' } } as any, async ($, on) => {
  const values = { prs: { id: 'prs', state: 'ok', text: '2 open · #12 changes requested' }, ci: { id: 'ci', state: 'error', text: 'Unexpected token' } }
  host(on, [], { ready: { list: [readyDef('ci', true), readyDef('prs', true)], values } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'group-checks' })
  for (const text of ['#12 changes requested', 'CI not working']) expect((await exactly(pane, text))?.color).toBe('error')
})

test('outside a git repo Project says so once, and keeps what is not about git', { options: { pane: 'project' } } as any, async ($, on) => {
  const values = Object.fromEntries([['branch', 'not a git repo'], ['changes', 'not a git repo'], ['ci', 'no origin remote'], ['prs', 'no origin remote'], ['tests', 'no checks recorded yet']].map(([id, text]) => [id, { id, state: 'empty', text }]))
  host(on, [], { ready: { list: Object.keys(values).map(id => readyDef(id, true)), values } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown.slice(shown.indexOf('▾ Project'))).toEqual(['▾ Project', 'Not a git repo', 'Tests', 'no checks recorded yet'])
  await pane.press({ key: 'group-checks' })
  expect(((await texts(pane)) as string[]).slice(-2)).toEqual([' · ', 'not a git repo'])
})

const accessValue = (problems: any[], names = ['Claude', 'Codex', 'Gemini', 'OpenCode']) => ({ id: 'access', state: 'ok', text: 'the summary', access: { problems, agents: names.map(name => ({ name, facts: name === 'Codex' ? [] : [{ label: 'Web', text: `${name} asks first` }] })), unchecked: ['Cursor'] } })
// A link's text, as the test reads it: its address, then what is drawn. The
// green name inside it is listed again, by itself.
const LINKED = 'https://github.com/Magithar/allowctlallowctl'
const RISKY = { agent: 'Claude', id: 'risky-commands', level: 'review', text: 'Claude can run 3 risky commands without asking', detail: 'find and nohup', fix: 'type /permissions in Claude Code' }
const GONE = { agent: 'Codex', id: 'gone-folders', level: 'tidy', text: 'Codex still trusts 3 folders that are gone', detail: '', fix: "remove them from Codex's config.toml" }

test('Access has a section of its own: each problem with a fix to press, then the agents that are fine; folded, it counts what is above and what only it shows', { options: { pane: 'checks,compact' } } as any, async ($, on) => {
  const value = accessValue([RISKY, GONE])
  value.access.agents = [{ name: 'Claude', facts: [{ label: 'Commands', text: 'ls, find' }, { label: 'Web', text: 'any website' }] }, { name: 'Codex', facts: [{ label: 'Trusts', text: '13 folders' }] }, ...value.access.agents.slice(2)] as any
  host(on, [], { home: '/Users/me', ready: { list: [readyDef('branch', true), readyDef('access', true)], values: { access: value } } })
  const ran: string[] = []
  on('command.run', { command: 'permissions' } as any, () => {
    ran.push('/permissions')
    return { text: '' }
  })
  const copies: string[] = []
  on('ui.copy', (_$, e: any) => {
    copies.push(e.text)
    return { value: { isCopied: true } }
  })
  let pass = () => {}
  on('clock.sleep', () => new Promise(resolve => (pass = () => resolve({ value: undefined }))) as any)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // Needs you shows what is to fix, so this starts as one line.
  const line = (await texts(pane)) as string[]
  expect(line.slice(line.indexOf('▸ Access'))).toEqual(['▸ Access', ' · 1 to fix above · 1 minor'])
  await pane.press({ key: 'group-access' })
  let shown = (await texts(pane)) as string[]
  expect(shown).not.toContain('the summary')
  expect(shown).not.toContain('access')
  // Codex's facts don't explain folders that are gone, so its row doesn't open.
  const folded = ['▾ Access', ' · 1 to fix above · 1 minor', '●', `▸ ${RISKY.text}`, '○', GONE.text, 'Open config.toml ›', '✓', 'Nothing to fix in Gemini and OpenCode', 'Checked by ', LINKED, 'allowctl', "It can't check Cursor"]
  expect(shown.slice(shown.indexOf('▾ Access'))).toEqual(folded)
  // What is to fix is said in full, with its button, in Needs you alone.
  for (const once of ['find and nohup', 'Open /permissions ›']) expect(shown.filter(t => t === once)).toHaveLength(1)
  // Bold means it opens.
  expect((await exactly(pane, `▸ ${RISKY.text}`))?.bold).toBe(true)
  expect((await pane.find({ type: 'Text', text: '●' }))?.props.color).toBe('warning')
  // Pressable is blue.
  const press = (await pane.find({ type: 'Text', text: 'Open /permissions ›' }))?.props
  expect([press?.bold, press?.color]).toEqual([undefined, '#4F86B8'])
  const link = await pane.find({ type: 'Link' })
  expect(link?.props.href).toBe('https://github.com/Magithar/allowctl')
  // Its name is in the logo's green, inside the link, where the desktop's own link colour can't cover it.
  const name = (link?.children as any[])[0]
  expect([name?.type, name?.props?.color, name?.children ?? name?.props?.children]).toEqual(['Text', 'success', ['allowctl']])
  // The fixes do something.
  await pane.press({ key: 'needs-fix-access:Claude risky-commands' })
  expect(ran).toEqual(['/permissions'])
  const pressed = pane.press({ key: 'fix-access:Codex gone-folders' })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(copies).toEqual(['/Users/me/.codex/config.toml'])
  expect(await texts(pane)).toContain('✓ copied')
  pass()
  await pressed
  // A row opens to the facts that explain it, and no others.
  await pane.press({ key: 'access:Claude risky-commands' })
  shown = (await texts(pane)) as string[]
  expect(shown).toContain('ls, find')
  expect(shown).not.toContain('any website')
  await pane.press({ key: 'group-access' })
  shown = (await texts(pane)) as string[]
  expect(shown.slice(shown.indexOf('▸ Access'))).toEqual(['▸ Access', ' · 1 to fix above · 1 minor'])
})

test("Access runs nothing but /permissions, says a fix it can't press, and copies /permissions where it can't open", { options: { pane: 'access' } } as any, async ($, on) => {
  const problems = [
    { ...RISKY, fix: 'type /clear in Claude Code' },
    { ...RISKY, id: 'tools', fix: 'type /permissions in Claude Code' },
    { agent: 'Codex', id: 'no-sandbox', level: 'high', text: 'Codex runs with no sandbox', detail: '', fix: "set sandbox_mode to workspace-write in Codex's config.toml" },
  ]
  host(on, [], { ready: { list: [readyDef('access', true)], values: { access: accessValue(problems) } } })
  on('command.run', { command: 'permissions' } as any, () => {
    throw new Error('not here')
  })
  const copies: string[] = []
  on('ui.copy', (_$, e: any) => {
    copies.push(e.text)
    return { value: { isCopied: true } }
  })
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'group-access' })
  const shown = (await texts(pane)) as string[]
  expect(shown).toContain('Fix: type /clear in Claude Code')
  // In Needs you, and not again in Access.
  expect(shown.filter(t => t === 'Open /permissions ›').length).toBe(1)
  // The path alone wouldn't say what to set, so the fix is said too.
  expect(shown.filter(t => t === `Fix: ${problems[2]!.fix}`)).toHaveLength(1)
  expect(shown).toContain('Open config.toml ›')
  await pane.press({ key: 'needs-fix-access:Claude tools' })
  expect(copies).toEqual(['/permissions'])
  expect(toasts.some(t => t.includes('copied /permissions'))).toBe(true)
})

test('Needs you comes first: failures, then access to fix and unfinished work; what can wait stays out', { options: { pane: 'work' } } as any, async ($, on) => {
  const ci = { id: 'ci', state: 'ok', text: 'failure · CI · 8 h ago' }
  const stopped = ['T-005', 'T-006', 'T-007', 'T-008'].map(id => handedOff(id, 'claude 2'))
  host(on, [...stopped, task('T-001', 'todo')], { ready: { list: [readyDef('ci', true), readyDef('access', true)], values: { ci, access: accessValue([RISKY, GONE]) } } })
  const ran: string[] = []
  on('command.run', { command: 'permissions' } as any, () => {
    ran.push('/permissions')
    return { text: '' }
  })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  const row = (id: string) => ['●', `${id} `, `title of ${id}`, 'stopped partway by claude 2', 'pick up']
  expect(shown.slice(4, shown.indexOf('▾ Tasks'))).toEqual(['Needs you', '●', 'CI failed · CI · 8 h ago', '●', RISKY.text, RISKY.detail, 'Open /permissions ›', ...row('T-005'), ...row('T-006'), ...row('T-007'), '… 1 more unfinished'])
  // A blank line between the items.
  expect((await pane.find({ key: 'needs-ci' }))?.props.marginTop).toBe(0)
  expect((await pane.find({ key: 'needs-T-005' }))?.props.marginTop).toBe(1)
  expect((await pane.find({ type: 'Text', text: '●' }))?.props.color).toBe('error')
  // The fix has a line of its own, under what it fixes.
  const lines = await pane.find({ key: 'needs-lines-access:Claude risky-commands' })
  expect(lines?.props.flexDirection).toBe('column')
  expect((lines?.children as any[]).filter(Boolean).map(l => l.type)).toEqual(['Box', 'Text', 'Button'])
  await pane.press({ key: 'needs-fix-access:Claude risky-commands' })
  expect(ran).toEqual(['/permissions'])
  // The line counts the same six, red for the failed run; what is minor stays out.
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(((await texts(band)) as string[]).slice(0, 3)).toEqual(['● 6 need you', ' · ', '1 ready'])
  expect((await band.find({ type: 'Text', text: '● 6 need you' }))?.props.color).toBe('error')
})

test('Ask me first, with one command, runs allowctl on its rules at once, says it is done, and undo puts them back', { options: { pane: 'work,access' } } as any, async ($, on) => {
  const time = { now: NOW }
  const ask = [{ name: 'find', why: 'can also delete files', ids: ['5729153b93bd', '356e3b753c48'] }]
  const values: Record<string, any> = { access: accessValue([{ ...RISKY, ask }]) }
  const ran: string[][] = []
  const toasts: string[] = []
  let fails = true
  const allowctl = (argv: string[]) => {
    ran.push(argv.slice(1))
    if (fails) return { value: { exitCode: 1, stdout: '', stderr: 'error: grant 5729153b93bd is not in the current scan, so nothing was changed', isStdoutTruncated: false, isStderrTruncated: false } }
    values.access = accessValue(argv[1] === 'undo' ? [{ ...RISKY, ask }] : [])
    return { value: { exitCode: 0, stdout: argv[1] === 'undo' ? '' : JSON.stringify({ snapshot_id: 'snap-1' }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  }
  host(on, [task('T-001', 'todo')], { time, allowctl, ready: { list: [readyDef('access', true)], values } })
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const press = async (key: string) => {
    await pane.press({ key })
    await settle()
    return (await texts(pane)) as string[]
  }
  // Refused: it says why, and still needs you.
  let shown = await press('needs-fix-access:Claude risky-commands')
  expect(toasts).toEqual(['board: grant 5729153b93bd is not in the current scan, so nothing was changed'])
  // Once: Access is folded while Needs you shows it.
  expect(shown.filter(t => t === 'Ask me first ›').length).toBe(1)
  fails = false
  shown = await press('needs-fix-access:Claude risky-commands')
  expect(ran.at(-1)).toEqual(['revoke', '--ask', '--grant', '5729153b93bd', '--grant', '356e3b753c48', '--yes', '--json'])
  expect(shown).toContain('Claude will ask first, from your next session')
  for (const gone of ['Needs you', 'Ask me first ›', 'All clear']) expect(shown).not.toContain(gone)
  shown = await press('needs-undo')
  expect(ran.at(-1)).toEqual(['undo', '--snapshot', 'snap-1', '--yes'])
  expect(shown).toContain('Needs you')
  expect(shown).not.toContain('undo')
  // After a while the line is gone by itself.
  await press('needs-fix-access:Claude risky-commands')
  time.now = NOW + 6 * 60_000
  await pane.unmount()
  const later = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(later)).toContain('All clear')
})

const ASKS = ['find', 'nohup', 'rm', 'curl', 'frob'].map((name, i) => ({ name, why: name === 'frob' ? '' : `why, ${name}`, ids: [`0000000${i}`] }))
const boxOf = (on: On, count: number, answers: (string | undefined)[]) => {
  const values: Record<string, any> = { access: accessValue([{ ...RISKY, ask: ASKS.slice(0, count) }]) }
  const ran: string[][] = []
  const boxes: any[] = []
  const toasts: string[] = []
  const allowctl = (argv: string[]) => {
    ran.push(argv.filter(a => /^\d+$/.test(a)))
    return { value: { exitCode: 0, stdout: JSON.stringify({ snapshot_id: 'snap-1' }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  }
  host(on, [], { allowctl, ready: { list: [readyDef('access', true)], values } })
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('tool.call', { tool: 'AskUserQuestion' } as any, (_$, e: any) => {
    const q = e.questions[0]
    boxes.push(q)
    const answer = answers.shift()
    if (answer === undefined) throw new Error('dismissed')
    return { result: { questions: e.questions, answers: { [q.question]: answer } } } as any
  })
  return { ran, boxes, toasts }
}

test('with more than one command a box asks which; only the ticked ones change', { options: { pane: 'access' } } as any, async ($, on) => {
  const { ran, boxes, toasts } = boxOf(on, 3, [undefined, 'just nohup please', 'nohup: why nohup, rm: why rm'])
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const press = async () => {
    await pane.press({ key: 'needs-fix-access:Claude risky-commands' })
    await settle()
  }
  // Esc, then something typed: nothing is run.
  await press()
  expect(boxes[0].question).toBe('Which commands should Claude ask you about first?')
  expect(boxes[0].multiSelect).toBe(true)
  expect(boxes[0].options.map((o: any) => o.label)).toEqual(['find: why find', 'nohup: why nohup', 'rm: why rm'])
  expect(toasts).toEqual([])
  await press()
  expect(toasts).toEqual(['board: nothing was changed; tick the commands in the list'])
  expect(ran).toEqual([])
  await press()
  expect(ran).toEqual([['00000001', '00000002']])
  expect(await texts(pane)).toContain('Claude will ask first about nohup and rm, from your next session')
})

test('past four commands the box has the riskiest three and all of them', { options: { pane: 'access' } } as any, async ($, on) => {
  const { ran, boxes } = boxOf(on, 5, ['All of them'])
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'needs-fix-access:Claude risky-commands' })
  await settle()
  expect(boxes[0].options.map((o: any) => o.label)).toEqual(['find: why find', 'nohup: why nohup', 'rm: why rm', 'All of them'])
  expect(ran).toEqual([['00000000', '00000001', '00000002', '00000003', '00000004']])
  expect(await texts(pane)).toContain('Claude will ask first, from your next session')
})

test('Needs you says why each command is a risk, three at most', { options: { pane: 'work,access' } } as any, async ($, on) => {
  const values: Record<string, any> = { access: accessValue([{ ...RISKY, ask: ASKS }]) }
  host(on, [task('T-001', 'todo')], { ready: { list: [readyDef('access', true)], values } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const needs = async (ui: any) => {
    const shown = (await texts(ui)) as string[]
    return shown.slice(shown.indexOf(RISKY.text) + 1, shown.indexOf('Ask me first ›'))
  }
  expect(await needs(pane)).toEqual(['find', 'why, find', 'nohup', 'why, nohup', 'rm', 'why, rm', 'and 2 more'])
  expect((await exactly(pane, 'why, find'))?.dimColor).toBe(true)
  // The reasons line up, past the longest name.
  expect((await pane.find({ key: 'why-find' }))?.children[0].props.width).toBe('nohup'.length + 2)
})

test('with no reasons from allowctl, Needs you keeps the list of names', { options: { pane: 'work,access' } } as any, async ($, on) => {
  const ask = ASKS.slice(0, 2).map(a => ({ ...a, why: '' }))
  host(on, [task('T-001', 'todo')], { ready: { list: [readyDef('access', true)], values: { access: accessValue([{ ...RISKY, ask }]) } } })
  await $.session.start(START)
  await settle()
  const shown = (await texts(await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any))) as string[]
  expect(shown).toContain('find and nohup')
  expect(shown).not.toContain('nohup')
})

test('Access with only what can wait starts open: nothing else shows it', { options: { pane: 'work,access' } } as any, async ($, on) => {
  host(on, [task('T-001', 'todo')], { ready: { list: [readyDef('access', true)], values: { access: accessValue([GONE]) } } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toEqual(expect.arrayContaining(['▾ Access', ' · 1 minor issue', GONE.text]))
})

test('Clean up runs allowctl tidy, says how many went, and undo brings them back; other Codex fixes open its file', { options: { pane: 'access' } } as any, async ($, on) => {
  const TIDY = { ...GONE, fix: 'run allowctl tidy', tidy: true }
  const SANDBOX = { agent: 'Codex', id: 'no-sandbox', level: 'high', text: 'Codex runs with no sandbox', detail: '', fix: "set sandbox_mode to workspace-write in Codex's config.toml" }
  const values: Record<string, any> = { access: accessValue([SANDBOX, TIDY]) }
  const ran: string[][] = []
  const opens: string[][] = []
  const allowctl = (argv: string[]) => {
    ran.push(argv.slice(1))
    values.access = accessValue(argv[1] === 'undo' ? [TIDY] : [])
    return { value: { exitCode: 0, stdout: argv[1] === 'undo' ? '' : JSON.stringify({ snapshot_id: 'snap-2', grant_ids: ['a', 'b', 'c'] }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  }
  host(on, [], { home: '/Users/me', allowctl, opens, ready: { list: [readyDef('access', true)], values } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'group-access' })
  const press = async (key: string) => {
    await pane.press({ key })
    await settle()
    return (await texts(pane)) as string[]
  }
  let shown = await press('needs-fix-access:Codex no-sandbox')
  expect(opens).toEqual([['open', '-t', '/Users/me/.codex/config.toml']])
  expect(shown).toContain('Clean up ›')
  // The button says it all: no line of what to type.
  expect(shown).not.toContain('Fix: run allowctl tidy')
  shown = await press('fix-access:Codex gone-folders')
  expect(ran).toEqual([['tidy', '--yes', '--json']])
  expect(shown).toContain('Removed 3 old folders from Codex')
  expect(shown).toContain('nothing to fix')
  shown = await press('access-undo')
  expect(ran.at(-1)).toEqual(['undo', '--snapshot', 'snap-2', '--yes'])
  expect(shown).toContain('Clean up ›')
  expect(shown).not.toContain('undo')
})

test('on the desktop, which can\'t open /permissions from here, the button says it copies', { options: { pane: 'access' } } as any, async ($, on) => {
  host(on, [], { ready: { list: [readyDef('access', true)], values: { access: accessValue([RISKY]) } } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'desktop', ...PANE } as any)
  expect(await texts(pane)).toContain('Copy /permissions ›')
  expect(await texts(pane)).not.toContain('Open /permissions ›')
})

test('All clear is said only once every check has answered', { options: { pane: 'work' } } as any, async ($, on) => {
  const values: Record<string, any> = { ci: { id: 'ci', state: 'offline', text: "offline · can't reach GitHub" }, access: accessValue([GONE]) }
  const time = { now: 1_000_000 }
  host(on, [task('T-001', 'todo')], { time, ready: { list: [readyDef('ci', true), readyDef('access', true)], values } })
  let tick = async () => {}
  on('clock.every', (_$, e: any) => (e.ms === 5_000 ? new Promise(resolve => (tick = async () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // CI can't be read, so nothing is claimed about it.
  expect(await texts(pane)).not.toContain('All clear')
  expect(await texts(pane)).not.toContain('Needs you')
  values.ci = { id: 'ci', state: 'ok', text: 'success · CI · 1 min ago' }
  time.now += 60_000
  await tick()
  await settle()
  // It says what it rests on. Access was read; it has only what can wait.
  expect(await texts(pane)).toEqual(expect.arrayContaining(['All clear', ' · checked Tasks, CI, Access']))
})

test('a check that is off, or can\'t answer and was never chosen, is left out of All clear', async ($, on) => {
  const list = [{ ...readyDef('ci', true), quiet: true }, readyDef('access', false)]
  host(on, [task('T-001', 'todo')], { ready: { list, values: { ci: { id: 'ci', state: 'missing', text: 'needs gh (GitHub CLI)' } } } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['All clear', ' · checked Tasks']))
  // On by default with nothing to say: no Project heading, no complaint.
  expect(shown.some(t => /Project|needs gh/.test(t))).toBe(false)
})

test('Access to fix needs you even with its card off; it draws no card', async ($, on) => {
  host(on, [task('T-001', 'todo')], { ready: { list: [{ ...readyDef('access', false), watched: true }], values: { access: accessValue([RISKY]) } } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['Needs you', RISKY.text]))
  expect(shown).not.toContain('Access')
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(((await texts(band)) as string[])[0]).toBe('● 1 needs you')
})

test('by default Project is one line between Tasks and task.md, saying how it stands; it opens on a press', async ($, on) => {
  const list = [{ ...readyDef('changes', true), quiet: true }, { ...readyDef('ci', true), quiet: true }]
  const values = { ci: { id: 'ci', state: 'ok', text: 'failure · CI · 8 min ago' }, changes: { id: 'changes', state: 'ok', text: '2 modified · 1 untracked' } }
  host(on, [task('T-001', 'todo')], { taskfile: TASKFILE, ready: { list, values } })
  const kept = store(on)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown).toEqual(expect.arrayContaining(['Needs you', 'CI failed · CI · 8 min ago', '▸ Project', '3 changes', 'CI failed']))
  const at = ['▾ Tasks', '▸ Project', '▸ From task.md', '▸ Limits'].map(t => shown.indexOf(t))
  expect(at).toEqual([...at].sort((a, b) => a - b))
  expect(at).not.toContain(-1)
  expect((await exactly(pane, 'CI failed'))?.color).toBe('error')
  await pane.press({ key: 'group-checks' })
  expect(await label(pane, 'group-checks')).toBe('▾ Project')
  expect(await texts(pane)).toContain('2 modified · 1 untracked')
  // Defaults change nothing you keep.
  expect(kept.get('paneBlocks')).toBeUndefined()
})

test('a pane arranged before this default keeps its blocks: ones on only by default add nothing', async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')], { ready: { list: [{ ...readyDef('ci', true), quiet: true }], values: { ci: { id: 'ci', state: 'ok', text: 'success · CI · 1 min ago' } } } })
  store(on, { paneBlocks: { from: 'work,todo,compact,usage', blocks: ['work', 'agents'] } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown.some(t => /Project|Limits/.test(t))).toBe(false)
  // CI isn't read there, so it isn't claimed.
  expect(shown).toContain(' · checked Tasks')
})

test('on the desktop, a dot sits on its first line and what is pressed starts where plain text does', { options: { pane: 'access' } } as any, async ($, on) => {
  const value = accessValue([RISKY, GONE])
  value.access.agents[0]!.facts = [{ label: 'Commands', text: 'ls, find' }]
  host(on, [], { ready: { list: [readyDef('access', true)], values: { access: value } } })
  await $.session.start(START)
  await settle()
  // Around a Box, the desktop draws no button of its own; the terminal keeps the plain one.
  for (const [surface, boxed] of [['desktop', true], ['terminal', false]] as const) {
    const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
    // Folded at first; it stays as it was left.
    if (surface === 'desktop') await pane.press({ key: 'group-access' })
    for (const key of ['access:Claude risky-commands', 'fix-access:Codex gone-folders', 'needs-fix-access:Claude risky-commands']) {
      const button = await pane.find({ key, type: 'Button' })
      const kinds = (button?.children as any[] | undefined)?.map(k => k?.type ?? typeof k)
      expect([surface, key, kinds]).toEqual([surface, key, [boxed ? 'Box' : 'Text']])
    }
    // The dot's row starts from its top, not centred on all its lines.
    expect((await pane.find({ key: 'row-access:Claude risky-commands' }))?.props.alignItems).toBe('flex-start')
    await pane.press({ key: 'access:Claude risky-commands' })
    expect(await texts(pane)).toContain(`${boxed ? '▾' : '▸'} ${RISKY.text}`)
    await pane.unmount()
  }
})

test('Access alone draws no empty Project heading; it follows a fix even when its summary reads the same', { options: { pane: 'checks' } } as any, async ($, on) => {
  const values: Record<string, any> = { access: accessValue([{ ...RISKY, level: 'high' }]) }
  const time = { now: 1_000_000 }
  host(on, [], { time, ready: { list: [readyDef('access', true)], values } })
  let tick = async () => {}
  on('clock.every', (_$, e: any) => (e.ms === 5_000 ? new Promise(resolve => (tick = async () => resolve({ value: undefined }))) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).not.toContain('▾ Project')
  expect((await pane.find({ type: 'Text', text: '●' }))?.props.color).toBe('error')
  values.access = accessValue([])
  time.now += 60_000
  await tick()
  await settle()
  const shown = (await texts(pane)) as string[]
  // All clear is one line.
  expect(shown.slice(shown.indexOf('Access'))).toEqual(['Access', ' · ', '✓ ', 'nothing to fix', ' · checked by ', LINKED, 'allowctl'])
  expect(shown).not.toContain('1 to fix')
})

test('Access without allowctl says what it needs, in its own section', { options: { pane: 'checks' } } as any, async ($, on) => {
  host(on, [], { ready: { list: [readyDef('access', true)], values: { access: { id: 'access', state: 'missing', text: 'needs allowctl' } } } })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = await texts(pane)
  expect(shown).not.toContain('▾ Project')
  expect(shown).toContain('Access')
  expect((await pane.find({ type: 'Text', text: 'needs allowctl' }))?.props.color).toBe('warning')
})

test('Access is a row of its own on the Blocks tab, not under Project; its tick is the shared one, and it moves by itself', { options: { band: 'summary,board', pane: 'work' } } as any, async ($, on) => {
  const calls = host(on, [], { ready: { list: [readyDef('branch', true), readyDef('access', true)], values: { access: accessValue([RISKY]) } } })
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await settle()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'project', 'access'])
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  let list = (await texts(pane)) as string[]
  expect(list.indexOf('[x] Access')).toBeGreaterThan(-1)
  expect(list.indexOf('[x] Access')).toBeLessThan(list.indexOf('▸ Project'))
  await pane.press({ key: 'fold-project' })
  list = (await texts(pane)) as string[]
  expect(list.filter(t => t.includes('] Access')).length).toBe(1)
  await pane.press({ key: 'tab-order' })
  await pane.press({ key: 'up-access' })
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'access', 'project'])
  // Unticked, it is off for every app, and leaves the pane; Project stays.
  await pane.press({ key: 'tab-blocks' })
  await pane.press({ key: 'pick-access' })
  await settle()
  expect(calls.some(argv => argv[2] === 'blocks' && argv[3] === 'off' && argv[4] === 'access')).toBe(true)
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'project'])
  expect(await texts(pane)).toContain('[ ] Access')
})

// The blocks the page has too: a minute passing is when the list is read again.
const PAGE_HAS = (on: Record<string, boolean | 'quiet'>) => ['live', 'timer', 'clock', 'todo'].map(id => ({ ...readyDef(id, !!on[id]), ...(id === 'todo' ? {} : { view: id }), ...(on[id] === 'quiet' ? { quiet: true } : {}) }))
const minutes = (on: On) => {
  let waiting: ((v: any) => void)[] = []
  on('clock.every', { ms: 60_000 } as any, () => new Promise(resolve => waiting.push(resolve)) as any)
  return async () => {
    const now = waiting
    waiting = []
    for (const r of now) r({ value: undefined })
    await settle()
  }
}

test('Agents, Timer, Clock and task.md are on or off in the panel and on the page together, from either', { options: { band: 'summary,board', pane: 'work' } } as any, async ($, on) => {
  const list = PAGE_HAS({ live: true, clock: true })
  const calls = host(on, [], { ready: { list } })
  const kept = store(on)
  const blocks = () => (kept.get('paneBlocks') as any).blocks
  const minute = minutes(on)
  const asked: any[] = []
  on('tool.call', { tool: 'AskUserQuestion' } as any, (_$, e: any) => {
    asked.push(e)
    throw new Error('dismissed')
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await settle()
  // What the page has on comes to the panel, and nobody is asked where they are for it.
  expect(blocks()).toEqual(['work', 'agents', 'pixel-clock'])
  expect(asked).toEqual([])
  // Turned off on the page, it leaves the panel; turned on there, it comes.
  list.find(b => b.id === 'live')!.enabled = false
  list.find(b => b.id === 'timer')!.enabled = true
  await minute()
  expect(blocks()).toEqual(['work', 'pixel-clock', 'timer'])
  expect(calls.some(argv => argv[2] === 'blocks' && (argv[3] === 'on' || argv[3] === 'off'))).toBe(false)
  // Ticked in the panel, the page has it too; unticked, it doesn't.
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  for (const name of ['agents', 'pixel-clock', 'todo']) await pane.press({ key: `pick-${name}` })
  await settle()
  expect(calls.filter(argv => argv[2] === 'blocks' && (argv[3] === 'on' || argv[3] === 'off')).map(argv => argv.slice(3, 5))).toEqual([['on', 'live'], ['off', 'clock'], ['on', 'todo']])
  expect([...blocks()].sort()).toEqual(['agents', 'timer', 'todo', 'work'])
  // The note says a tick reached the page, and only where it did.
  const said = async () => ((await texts(pane)) as string[]).find(t => t.startsWith('saved'))
  await pane.press({ key: 'tab-blocks' })
  await pane.press({ key: 'pick-timer' })
  expect(await said()).toBe('saved · Timer off, here and on the page')
  await pane.press({ key: 'pick-work' })
  expect(await said()).toBe('saved · Timer off, here and on the page · Tasks off')
  await pane.press({ key: 'pick-timer' })
  await pane.press({ key: 'pick-work' })
  await settle()
  expect(await said()).toBeUndefined()
  // Reading the page's list again changes nothing: they agree.
  await minute()
  expect([...blocks()].sort()).toEqual(['agents', 'timer', 'todo', 'work'])
})

test('one turned off on the page leaves the panel within a second or so, not at the next minute', { options: { band: 'summary,board', pane: 'work' } } as any, async ($, on) => {
  const list = PAGE_HAS({ live: true })
  const files: Record<string, number> = { '/home/.config/modboard/settings.json': 1 }
  on('fs.stat', (_$, e: any) => (e.path in files ? { value: { kind: 'file', size: 10, mtimeMs: files[e.path], isLink: false } } : Promise.reject(new Error('ENOENT'))) as any)
  let waiting: ((v: any) => void)[] = []
  on('clock.every', (_$, e: any) => new Promise(resolve => void (e.ms === 1_000 && waiting.push(resolve))) as any)
  host(on, [], { ready: { list }, weatherAt: { now: null } })
  const kept = store(on)
  await $.session.start(START)
  await settle()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'agents'])
  list.find(b => b.id === 'live')!.enabled = false
  files['/home/.config/modboard/settings.json'] = 2
  const now = waiting
  waiting = []
  for (const r of now) r({ value: undefined })
  await settle()
  await settle()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work'])
})

test('the first time, what is ticked in the panel and off on the page stays, and one on only by default is not added', { options: { band: 'summary,board', pane: 'work,agents' } } as any, async ($, on) => {
  const list = PAGE_HAS({ todo: 'quiet' })
  host(on, [], { ready: { list } })
  const kept = store(on, { paneBlocks: { from: 'work,agents', blocks: ['work', 'agents'] } })
  const minute = minutes(on)
  await $.session.start(START)
  await settle()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'agents'])
  expect(kept.get('pageBlocks')).toEqual({ live: false, timer: false, clock: false, todo: true })
  // From then on a change is followed.
  list.find(b => b.id === 'live')!.enabled = true
  await minute()
  list.find(b => b.id === 'live')!.enabled = false
  await minute()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work'])
})

test('a change made on the page while Claude Code was closed is followed at the next start', { options: { band: 'summary,board', pane: 'work,agents' } } as any, async ($, on) => {
  host(on, [], { ready: { list: PAGE_HAS({ timer: true }) } })
  const kept = store(on, { paneBlocks: { from: 'work,agents', blocks: ['work', 'agents'] }, pageBlocks: { live: true, timer: false, clock: false, todo: false } })
  await $.session.start(START)
  await settle()
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work', 'timer'])
})

test('a tick the page could not save goes back, and says why', { options: { band: 'summary,board', pane: 'work' } } as any, async ($, on) => {
  host(on, [], { ready: { list: PAGE_HAS({}), refuse: true } })
  const kept = store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await settle()
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'pick-agents' })
  await settle()
  expect(toasts).toEqual(['board: could not save your settings'])
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['work'])
  expect(await texts(pane)).toContain('[ ] Agents')
})

test('Access is not on the Blocks tab until it is added; a /config command named access still works', { options: { band: 'board', blocks: '{"access": "echo mine"}', pane: 'work,access' } } as any, async ($, on) => {
  host(on, [], { ready: { list: [readyDef('branch', false)] } })
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain('mine')
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  expect(((await texts(pane)) as string[]).some(t => t.includes('] Access'))).toBe(false)
})

test('the Blocks tab groups as the pane does: limits over the bars, project over the ready-made blocks', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [], { ready: { list: [readyDef('branch', true, 'current git branch'), readyDef('ci', false, 'latest GitHub Actions run')] } })
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  let list = (await texts(pane)) as string[]
  const at = (start: string) => list.findIndex(t => t.startsWith(start))
  // The single blocks first, then the groups below, folded, each a ▸ row
  // with no tick of its own.
  expect(list.slice(-4)).toEqual(['▸ Project', ' · Branch', '▸ Limits', ' · Plan, Context'])
  expect(list.some(t => t.includes('[') && t.includes('project'))).toBe(false)
  expect(at('[x] Plan')).toBe(-1)
  expect(at('[x] Branch')).toBe(-1)
  // The heading opens the rows, right after it, and says ▾; what is on is then in the rows.
  await pane.press({ key: 'fold-limits' })
  list = (await texts(pane)) as string[]
  // Each row is its name, a ticked one's tick, then its description.
  // By what they show, not the names settings use.
  expect([at('[x] Plan'), at('[x] Context')].sort((a, b) => a - b)).toEqual([at('▾ Limits') + 1, at('▾ Limits') + 4])
  await pane.press({ key: 'fold-project' })
  list = (await texts(pane)) as string[]
  expect(at('[x] Branch')).toBe(at('▾ Project') + 1)
  expect(at('[ ] CI')).toBe(at('▾ Project') + 4)
  // Project is on the pane by default: nothing had to be saved for it.
  expect(kept.get('paneBlocks')).toBeUndefined()
  // Unticking the last bar takes the bars off the pane; ticking one brings it back.
  await pane.press({ key: 'pick-usage' })
  await pane.press({ key: 'pick-compact' })
  await pane.press({ key: 'fold-limits' })
  expect((await texts(pane)) as string[]).toContain(' · all off')
  await pane.press({ key: 'fold-limits' })
  expect((kept.get('paneBlocks') as any).blocks.some((n: string) => ['usage', 'compact'].includes(n))).toBe(false)
  await pane.press({ key: 'pick-usage' })
  expect((kept.get('paneBlocks') as any).blocks).toContain('usage')
  // The rows stay open through the ticks; pressed again, the row folds them.
  await pane.press({ key: 'fold-project' })
  list = (await texts(pane)) as string[]
  expect(at('[x] Branch')).toBe(-1)
  expect(at('▸ Project')).toBeGreaterThan(-1)
})

test('the list has two left edges, and two folded groups sit together', { options: { band: 'summary,board' } } as any, async ($, on) => {
  host(on, [], { ready: { list: [readyDef('branch', true, 'the git branch')] } })
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const box = async (key: string) => ((await pane.findAll({ type: 'Box' })) as any[]).find(b => (b.key ?? b.props.key) === key)
  expect((await box('row-pick-work'))?.props.paddingLeft).toBe(2)
  expect((await box('group-row-project'))?.props.paddingLeft).toBeUndefined()
  expect(await box('gap-project')).toBeTruthy()
  expect(await box('gap-limits')).toBeUndefined()
  // Open, Project's rows are parted from the next group.
  await pane.press({ key: 'fold-project' })
  expect(await box('gap-limits')).toBeTruthy()
})

test('a ready block on puts Project on the pane and runs; the last one off takes the group away, and nothing runs', { options: { pane: 'work' } } as any, async ($, on) => {
  const calls = host(on, [], { ready: { list: [readyDef('branch', true)] } })
  const kept = store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await settle()
  const runs = () => calls.filter(argv => argv[2] === 'blocks' && argv[3] === 'run').length
  // On at start, so the group joins the pane and the block runs.
  expect((kept.get('paneBlocks') as any).blocks).toContain('project')
  expect(runs()).toBe(1)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  await band.press({ key: 'blocks' })
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  await pane.press({ key: 'fold-project' })
  await pane.press({ key: 'pick-ready-branch' })
  await settle()
  expect((kept.get('paneBlocks') as any).blocks).not.toContain('project')
  expect(runs()).toBe(1)
})

test("a pane saved with checks, the group's old name, still shows it as project", { options: { blocks: '{"ci": "echo green"}' } } as any, async ($, on) => {
  host(on, [])
  store(on, { paneBlocks: { from: 'work,todo,compact,usage', blocks: ['work', 'checks'] } })
  await $.session.start(START)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await label(pane, 'group-checks')).toBe('▾ Project')
})

test('the timer: one press on a length starts it on every board, stop ends it', { options: { band: 'timer', pane: 'timer' } } as any, async ($, on) => {
  const time = { now: NOW }
  const calls = host(on, [], { time })
  store(on)
  await $.session.start(START)
  await settle()
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await under(pane)).toEqual(['Timer', '5 min', '15 min', '25 min', 'other'])
  // What to press is blue.
  for (const what of ['5 min', '25 min', 'other']) expect((await exactly(pane, what))?.color).toBe('#4F86B8')
  await pane.press({ key: 'timer-25' })
  expect(calls).toContainEqual(expect.arrayContaining(['timer', '25']))
  expect(await texts(band)).toEqual(['⏱ 25:00'])
  expect(await under(pane)).toEqual(['Timer', ' · 25:00 of 25 min', 'stop'])
  expect((await exactly(pane, 'stop'))?.color).toBe('#4F86B8')
  await pane.press({ key: 'timer-stop' })
  expect(calls).toContainEqual(expect.arrayContaining(['timer', 'off']))
  expect(await under(pane)).toEqual(['Timer', '5 min', '15 min', '25 min', 'other'])
})

test('other asks how many minutes: Esc or not a number starts none, a typed one starts it, one started meanwhile stays', { options: { pane: 'timer' } } as any, async ($, on) => {
  const calls = host(on, [])
  store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  const answers: (string | undefined)[] = [undefined, '0', '601', 'soon', '40', '45 min']
  let meanwhile: null | (() => Promise<unknown>) = null
  on('tool.call', { tool: 'AskUserQuestion' } as any, async (_$, e: any) => {
    await meanwhile?.()
    const answer = answers.shift()
    if (answer === undefined) throw new Error('dismissed')
    return { result: { questions: e.questions, answers: { [e.questions[0].question]: answer } } } as any
  })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const other = async () => {
    await pane.press({ key: 'timer-other' })
    await settle()
  }
  const started = () => calls.filter(c => c[2] === 'timer' && /^\d+$/.test(c[3] ?? '')).map(c => c[3])
  await other()
  expect(toasts).toEqual([])
  for (const said of ['0', '601', 'soon']) {
    await other()
    expect(toasts.at(-1)).toBe(`board: "${said}" is not a number of minutes, 1 to 600`)
  }
  expect(started()).toEqual([])
  await other()
  expect(started()).toEqual(['40'])
  expect(await under(pane)).toEqual(['Timer', ' · 40:00 of 40 min', 'stop'])
  await pane.press({ key: 'timer-stop' })
  // An agent starts one while the question is up: it isn't replaced.
  meanwhile = () => $.tool.call({ tool: 'mcp__modboard__board_timer', minutes: 10 } as any) as any
  await other()
  expect(started()).toEqual(['40', '10'])
  expect(toasts.at(-1)).toMatch(/started meanwhile/)
})

test('an agent starts the timer with any length and a note; once up it says so, and clear ends it', { options: { band: 'timer', pane: 'timer' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'test' } }))
  on('audio.play', () => ({ value: undefined }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  // Every one-second clock (the timer's, sync's), by hand: each call is one tick.
  let waiting: ((v: any) => void)[] = []
  const second = async () => {
    const now = waiting
    waiting = []
    for (const r of now) r({ value: undefined })
    await settle()
  }
  on('clock.every', (_$, e: any) => (e.ms === 1_000 ? new Promise(resolve => waiting.push(resolve)) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const timerTool = async (input: object) => ((await $.tool.call({ tool: 'mcp__modboard__board_timer', ...input } as any)) as any).result
  expect(await timerTool({ minutes: 40, note: 'the build' })).toBe('the timer runs 40 min, on every board and here: the build')
  expect(await timerTool({ minutes: 0 })).toMatch(/^error: minutes/)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await texts(pane)).toContain(' · 40:00 of 40 min · the build')
  time.now = NOW + 60_000
  await second()
  time.now = NOW + 41 * 60_000
  await second()
  // It ran out while this session watched: it rings.
  expect(toasts).toContain('⏰ 40 min up · the build')
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏱ 40 min up'])
  // Up, there is one thing to do.
  expect(await under(pane)).toEqual(['Timer', ' · 40 min up · the build', ' · ', '40 min up', ' · the build', 'clear'])
  await pane.press({ key: 'timer-clear' })
  expect(await texts(pane)).toContain('other')
  expect(await texts(pane)).not.toContain('clear')
  expect(await timerTool({ off: true })).toBe('the timer is stopped, on every board')
})

const BOTH = { options: { band: 'blocks,board', pane: 'work,timer,compact,pixel-clock', location: 'Bengaluru' } } as any
test('the clock and the timer, both ticked, are one section: running, the big digits count down and the time is beside', BOTH, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  store(on)
  openMeteo(on)
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const clockPart = async () => {
    const all = (await texts(pane)) as string[]
    return all.slice(all.findIndex(t => t.endsWith(' Clock')))
  }
  // Where the first of the two sits, before Limits; one Timer, in it.
  const idle = await clockPart()
  expect(idle.slice(4, 13)).toEqual(['☀ 18°', 'Bengaluru', 'Clear · High 24°', 'set alarm', 'Timer', '5 min', '15 min', '25 min', 'other'])
  expect(idle.some(t => t.endsWith(' Limits'))).toBe(true)
  expect(idle.filter(t => t === 'Timer')).toHaveLength(1)
  await ($.tool.call({ tool: 'mcp__modboard__board_timer', minutes: 25, note: 'the build' } as any) as any)
  const running = await clockPart()
  // 25:00
  expect(running[1]).toBe('▀▀█ █▀▀   █▀█ █▀█')
  expect(running.slice(4, 7)).toEqual(['the build · 25 min', 'stop', '09:41 now · ☀ 18°'])
  expect(running).not.toContain('Timer')
  await pane.press({ key: 'group-clock' })
  expect((await clockPart())[1]).toBe(' · 25:00 left · 09:41 · ☀ 18°')
  expect((await exactly(pane, '25:00 left'))?.color).toBe('#F27238')
  await pane.press({ key: 'group-clock' })
  await pane.press({ key: 'timer-stop' })
  expect((await clockPart())[1]).toBe('█▀█ █▀█   █ █ ▀█ ')
  expect(await clockPart()).toContain('other')
})

test('once the timer is up the digits are the time again, and its row says so', BOTH, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  store(on)
  openMeteo(on)
  await $.session.start(START)
  await settle()
  await ($.tool.call({ tool: 'mcp__modboard__board_timer', minutes: 5 } as any) as any)
  time.now = NOW + 6 * 60_000
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  // 09:47
  expect(await texts(pane)).toContain('█▀█ █▀█   █ █ ▀▀█')
  expect(await texts(pane)).toContain('5 min up')
  // Folded, that is yellow.
  await pane.press({ key: 'group-clock' })
  expect((await exactly(pane, '5 min up'))?.color).toBe('warning')
  await pane.press({ key: 'group-clock' })
  await pane.press({ key: 'timer-clear' })
  expect(await texts(pane)).toContain('other')
  expect(await texts(pane)).not.toContain('clear')
})

test('a ringing alarm has the digits before a running timer, which keeps its row and its own stop', { options: { pane: 'pixel-clock,timer', alarm: '9:41' } } as any, async ($, on) => {
  const time = { now: NOW }
  host(on, [], { time })
  store(on)
  on('ui.toast', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'test' } }))
  on('audio.play', () => ({ value: undefined }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  await intoTheMinute($, on, time)
  await ($.tool.call({ tool: 'mcp__modboard__board_timer', minutes: 25 } as any) as any)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown).toContain('⏰ 09:41')
  expect(shown).toContain('█▀█ █▀█   █ █ ▀█ ')
  expect(shown).toContain('Timer')
  expect(await pane.find({ key: 'timer-stop' })).toBeTruthy()
  await pane.press({ key: 'alarm-stop' })
  expect(await texts(pane)).toContain('25 min timer')
})

test('set alarm asks when: a length from now, a typed time, or Esc for none; once set, its time takes the place', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  const answers: (string | undefined)[] = [undefined, 'soon', 'In 30 minutes']
  on('tool.call', { tool: 'AskUserQuestion' } as any, (_$, e: any) => {
    const question = e.questions[0].question
    const answer = answers.shift()
    if (answer === undefined) throw new Error('declined')
    return { result: { questions: e.questions, answers: { [question]: answer } } } as any
  })
  await $.session.start(START)
  await settle()
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const press = async () => {
    await pane.press({ key: 'alarm-set' })
    await settle()
  }
  await press()
  expect(toasts).toEqual([])
  await press()
  expect(toasts[0]).toContain('"soon" is not a time')
  const set = await exactly(pane, 'set alarm')
  expect([set?.bold, set?.color]).toEqual([undefined, '#4F86B8'])
  await press()
  expect(await texts(pane)).toContain('⏰ 10:11')
  expect(await texts(pane)).not.toContain('set alarm')
})

test('on the desktop the digits are one solid image that reads as the time; the terminal keeps its text', { options: { pane: 'pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  await $.session.start(START)
  await settle()
  const desktop = await $.ui.mount({ plugin: 'modboard', surface: 'desktop', ...PANE } as any)
  const image = (await desktop.find({ type: 'Svg' }))?.props
  expect([image?.alt, image?.width, image?.height]).toEqual(['09:41', 170, 60])
  expect(image?.source).toContain('fill="#F27238"')
  // The first 0: solid down its left side, six pixels, none missing between rows.
  for (const y of [0, 1, 2, 3, 4, 5]) expect(image?.source).toContain(`M0 ${y}h1v1h-1z`)
  expect(((await texts(desktop)) as string[]).some(t => /[█▀▄]/.test(t))).toBe(false)
  await desktop.unmount()
  const terminal = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(await terminal.find({ type: 'Svg' })).toBeFalsy()
})

test('on the Order tab the clock and the timer are one row, and move together', { options: { band: 'summary,board', pane: 'work,timer,compact,pixel-clock' } } as any, async ($, on) => {
  host(on, [])
  const kept = store(on)
  const pane = await openOrder($, on)
  expect(await order(pane)).toEqual(['tasks', 'clock', 'context'])
  await pane.press({ key: 'up-clock' })
  expect(await order(pane)).toEqual(['clock', 'tasks', 'context'])
  expect((kept.get('paneBlocks') as any).blocks).toEqual(['timer', 'pixel-clock', 'work', 'compact'])
})

test('sync: the board is read again the second its file changes, and not while it stays the same', async ($, on) => {
  const calls = host(on, [])
  store(on)
  const files: Record<string, number> = { '/repo/.modboard/board.json': 1, '/home/.config/modboard/alarms.json': 1 }
  on('fs.stat', (_$, e: any) => (e.path in files ? { value: { kind: 'file', size: 10, mtimeMs: files[e.path], isLink: false } } : Promise.reject(new Error('ENOENT'))) as any)
  let waiting: ((v: any) => void)[] = []
  const second = async () => {
    const now = waiting
    waiting = []
    for (const r of now) r({ value: undefined })
    await settle()
  }
  on('clock.every', (_$, e: any) => (e.ms === 1_000 ? new Promise(resolve => waiting.push(resolve)) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  const views = () => calls.filter(c => c[2] === 'view').length
  const timers = () => calls.filter(c => c[2] === 'timer').length
  const before = views()
  await second()
  await second()
  expect(views()).toBe(before)
  files['/repo/.modboard/board.json'] = 2
  await second()
  expect(views()).toBe(before + 1)
  // The alarms file: the timer and the alarms are read again, not the board.
  const timerReads = timers()
  files['/home/.config/modboard/alarms.json'] = 2
  await second()
  expect(timers()).toBe(timerReads + 1)
  expect(views()).toBe(before + 1)
})

test('a timer another display already rang stays quiet here, and still says it is up', { options: { band: 'timer', pane: 'timer' } } as any, async ($, on) => {
  const time = { now: NOW }
  const calls = host(on, [], { time, ringTaken: true })
  store(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'test' } }))
  on('audio.play', () => ({ value: undefined }))
  on('clock.sleep', () => new Promise(() => {}) as any)
  let waiting: ((v: any) => void)[] = []
  const second = async () => {
    const now = waiting
    waiting = []
    for (const r of now) r({ value: undefined })
    await settle()
  }
  on('clock.every', (_$, e: any) => (e.ms === 1_000 ? new Promise(resolve => waiting.push(resolve)) : new Promise(() => {})) as any)
  await $.session.start(START)
  await settle()
  await ($.tool.call({ tool: 'mcp__modboard__board_timer', minutes: 5 } as any) as any)
  await second()
  time.now = NOW + 6 * 60_000
  await second()
  expect(calls.some(c => c[2] === 'timer' && c[3] === '--take')).toBe(true)
  expect(toasts.filter(t => t.includes('min up'))).toEqual([])
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect(await texts(band)).toEqual(['⏱ 5 min up'])
})

test('/board timer starts, says and stops the shared timer', { options: { band: 'timer' } } as any, async ($, on) => {
  host(on, [])
  store(on)
  await $.session.start(START)
  await settle()
  const say = async (args: string) => ((await $.command.run({ command: 'board', args } as any)) as any).text
  expect(await say('timer')).toBe('No timer running. /board timer 25 starts one.')
  expect(await say('timer 40 the build')).toBe('Timer set: 40 min · the build.')
  expect(await say('timer')).toBe('Timer: 40:00 left of 40 min · the build')
  expect(await say('timer soon')).toMatch(/not a number of minutes/)
  expect(await say('timer off')).toBe('Timer stopped.')
  expect(await say('timer')).toBe('No timer running. /board timer 25 starts one.')
})

test('in the desktop app, the first session says once how to see the board beside the chat; a terminal never', async ($, on) => {
  const kept = store(on)
  host(on, [], { entrypoint: 'claude-desktop' })
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  await $.session.start(START)
  await settle()
  expect(toasts).toContain('modBOARD: ask Claude to "open the board" to see it live beside the chat.')
  // The next session, in the same install: not again.
  toasts.length = 0
  await $.session.start(START)
  await settle()
  expect(toasts.filter(t => t.includes('open the board'))).toEqual([])
  void kept
})

test('a terminal session never shows the browser-pane hint', async ($, on) => {
  store(on)
  host(on, [], { entrypoint: 'cli' })
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  await $.session.start(START)
  await settle()
  expect(toasts.filter(t => t.includes('open the board'))).toEqual([])
})

test('board_panel opens modPanel for the model: at the board, or at the list of blocks; open already, it says so', async ($, on) => {
  host(on, [task('T-001', 'claimed', 'codex')])
  const opened: any[] = []
  on('ui.open', (_$, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  await $.session.start(START)
  const panel = async (input: object = {}) => ((await $.tool.call({ tool: 'mcp__modboard__board_panel', ...input } as any)) as any).result as string
  expect(await panel()).toMatch(/^The panel is open beside the chat\./)
  expect(opened.map(e => e.id)).toEqual(['modboard'])
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect(((await texts(pane)) as string[])[1]).not.toBe('Blocks')
  expect(await panel()).toBe('The panel is already open.')
  // Open, blocks turns it to the list, and no second pane opens.
  expect(await panel({ blocks: true })).toMatch(/at the list of blocks/)
  expect(opened).toHaveLength(1)
  expect(((await texts(pane)) as string[])[1]).toBe('Blocks')
  expect(await panel({ blocks: true })).toBe('The panel is already open at the list of blocks.')
  // And back to the board.
  await panel()
  expect(((await texts(pane)) as string[])[1]).not.toBe('Blocks')
})

test('board_panel says to type /board where the pane cannot be placed', async ($, on) => {
  host(on, [])
  on('ui.open', () => ({ value: { isPlaced: false } }))
  await $.session.start(START)
  const out = ((await $.tool.call({ tool: 'mcp__modboard__board_panel' } as any)) as any).result
  expect(out).toMatch(/type \/board/)
})

const look = async (ui: any, text: string) => (await ui.find({ type: 'Text', text }))?.props

test('/board look opens the three looks; one press puts one on for every display', async ($, on) => {
  // One set elsewhere (the Board, another session) shows here.
  const chosen = { now: LOOKS[1]!.colours as Record<string, string> }
  const broken = { now: false }
  host(on, [], { chosen, broken })
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined }
  })
  await $.session.start(START)
  expect((await $.command.run({ command: 'board', args: 'look' } as any)).text).toBe('Looks opened.')
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const shown = (await texts(pane)) as string[]
  expect(shown.slice(1, 7)).toEqual(['Blocks', ' ', 'Order', ' ', 'Look', '━━━━'])
  for (const name of ['Classic', 'Mono', 'Clear']) expect(shown).toContain(name)
  expect((await look(pane, 'Mono')).color).toBe(CAP_COLOR)
  expect((await look(pane, 'Classic')).color).toBeUndefined()
  // Each row's dots are its own look's, not the one that is on.
  const dots = async () => (await pane.findAll({ type: 'Text' })).filter((t: any) => t.text === '● ').map((t: any) => t.props.color)
  const own = await dots()
  expect(own.slice(0, 6)).toEqual(['success', 'warning', 'error', 'grey', 'warning', 'error'])
  await pane.press({ key: 'look-clear' })
  expect(chosen.now).toEqual(LOOKS[2]!.colours)
  expect((await exactly(pane, 'Clear'))?.color).toBe(CAP_COLOR)
  expect(await dots()).toEqual(own)
  // One that can't be saved changes nothing, and says why.
  broken.now = true
  await pane.press({ key: 'look-mono-about' })
  expect((await exactly(pane, 'Clear'))?.color).toBe(CAP_COLOR)
  expect(toasts.join()).toContain('settings are busy')
})

test('chosen colours reach every place that means the same; the logo stays green and a bar never looks full', { options: { band: 'summary,compact,board', pane: 'work,compact' } } as any, async ($, on) => {
  host(on, [{ ...task('T-001', 'claimed', 'codex'), labels: ['kind=bug'] }, handedOff('T-005', 'claude 2')], { chosen: { now: { text: '#eeeeee', muted: 'teal', active: 'cyan', attention: '#ff8800', alarm: 'magenta', bug: 'pink' } } })
  store(on)
  on('session.measure', (_$, e: any) => ({ changed: e.changed }))
  await $.session.start(START)
  await $.session.measure({ ...measure(10), context: { window: 200000, percent: 92 }, changed: ['context'] } as any)
  const band = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...BAND } as any)
  expect((await look(band, '1 in progress')).color).toBe('cyan')
  expect((await look(band, '● 1 needs you')).color).toBe('#ff8800')
  expect((await look(band, 'modBOARD')).color).toBe('success')
  expect((await look(band, 'edit')).color).toBe(CAP_COLOR)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  expect((await look(pane, 'modBOARD')).color).toBe('success')
  // Its totals show once Tasks is folded.
  await pane.press({ key: 'group-tasks' })
  expect((await look(pane, '1 in progress')).color).toBe('cyan')
  await pane.press({ key: 'group-tasks' })
  expect((await look(pane, 'claude 2')).color).toBe('#ff8800')
  expect((await look(pane, 'bug')).color).toBe('bashBorder')
  expect((await look(pane, '92%')).color).toBe('magenta')
  expect((await look(pane, 'title of T-001')).color).toBe('#eeeeee')
  expect([(await look(pane, 'T-001')).color, (await look(pane, 'T-001')).dimColor]).toEqual(['planMode', false])
  // The bar's empty part is the same glyph as its used part: still dimmed.
  const track = (await pane.findAll({ type: 'Text' })).filter((t: any) => t.text === '▓').map((t: any) => t.props)
  expect(track.some((p: any) => p.dimColor && p.color === 'planMode')).toBe(true)
})

// What to press keeps its blue in every look, while the feature label
// follows the look. Undo too, once a fix is pressed.
for (const l of LOOKS)
  test(`what to press is the same blue in ${l.name}; the arrow is on fixes only`, { options: { pane: 'work,access,pixel-clock' } } as any, async ($, on) => {
    const ask = [{ name: 'find', why: 'can also delete files', ids: ['5729153b93bd'] }]
    const values: Record<string, any> = { access: accessValue([{ ...RISKY, ask }]) }
    const allowctl = () => {
      values.access = accessValue([])
      return { value: { exitCode: 0, stdout: JSON.stringify({ snapshot_id: 'snap-1' }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    host(on, [{ ...task('T-001', 'claimed', 'codex'), labels: ['kind=feature'] }], { chosen: { now: l.colours as Record<string, string> }, allowctl, ready: { list: [readyDef('access', true)], values } })
    store(on)
    on('ui.toast', () => ({ value: undefined }))
    await $.session.start(START)
    await settle()
    const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
    const colours = async (text: string) => (await pane.findAll({ type: 'Text' })).filter((t: any) => t.text === text).map((t: any) => t.props.color)
    expect(await colours('Ask me first ›')).toEqual(['#4F86B8'])
    expect(await colours('set alarm')).toEqual(['#4F86B8'])
    expect(await colours('set city')).toEqual(['#4F86B8'])
    if (l.name === 'mono') expect(await colours('feature')).toEqual(['grey'])
    if (l.name === 'classic') expect(await colours('feature')).toEqual(['#C0509A'])
    await pane.press({ key: 'needs-fix-access:Claude risky-commands' })
    await settle()
    const undo = await colours('undo')
    expect(undo.length).toBeGreaterThan(0)
    expect(new Set(undo)).toEqual(new Set(['#4F86B8']))
  })

test('a look shows at once with its sample, says nothing when saved, and the last of two quick presses is the one kept', async ($, on) => {
  const chosen = { now: {} as Record<string, string> }
  const broken = { now: false }
  const saves: { name: string; done: () => void }[] = []
  host(on, [], { chosen, broken, slow: { save: name => new Promise<void>(done => saves.push({ name, done })) } })
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const toasts: string[] = []
  on('ui.toast', (_$, e: any) => (toasts.push(e.text), { value: undefined }))
  await $.session.start(START)
  await $.command.run({ command: 'board', args: 'look' } as any)
  const pane = await $.ui.mount({ plugin: 'modboard', surface: 'terminal', ...PANE } as any)
  const colour = async (text: string) => (await exactly(pane, text))?.color
  // Only what a look changes is in the sample.
  for (const gone of ['Preview', 'Ask me first ›', '62%']) expect(await texts(pane)).not.toContain(gone)
  expect([await colour('2 in progress'), await colour('feature')]).toEqual(['success', '#C0509A'])
  const first = pane.press({ key: 'look-mono' })
  await settle()
  // Not saved yet, but shown.
  expect([await colour('Mono'), await colour('2 in progress'), await colour('feature')]).toEqual([CAP_COLOR, 'grey', 'grey'])
  const second = pane.press({ key: 'look-clear' })
  await settle()
  expect(await colour('feature')).toBe('#3f97e0')
  expect(saves.map(x => x.name)).toEqual(['mono'])
  saves[0]!.done()
  await settle()
  // The first save landing doesn't put its look back.
  expect(await colour('Clear')).toBe(CAP_COLOR)
  expect(saves.map(x => x.name)).toEqual(['mono', 'clear'])
  saves[1]!.done()
  await Promise.all([first, second])
  await settle()
  expect(chosen.now).toEqual(LOOKS[2]!.colours)
  expect(((await texts(pane)) as string[]).join()).not.toContain('saved')
  // One that can't be saved goes back, and says why.
  broken.now = true
  const third = pane.press({ key: 'look-classic' })
  await settle()
  expect(await colour('Classic')).toBe(CAP_COLOR)
  saves[2]!.done()
  await third
  await settle()
  expect(await colour('Clear')).toBe(CAP_COLOR)
  expect(((await texts(pane)) as string[]).join()).not.toContain('saved')
  expect(toasts.join()).toContain('settings are busy')
})

test('the line under the open tab is a row of its own, on the desktop as in the terminal', async ($, on) => {
  host(on, [])
  store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start(START)
  await $.command.run({ command: 'board', args: 'look' } as any)
  for (const surface of ['desktop', 'terminal']) {
    const pane = await $.ui.mount({ plugin: 'modboard', surface, ...PANE } as any)
    expect(((await texts(pane)) as string[]).slice(1, 7)).toEqual(['Blocks', ' ', 'Order', ' ', 'Look', '━━━━'])
    expect((await exactly(pane, 'Look'))?.underline).toBeFalsy()
  }
})

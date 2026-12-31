// Draws pictures of the /board pane for the README and docs/REFERENCE.md with headless Chrome, in
// the look of the pane in a terminal: the same background, font and colours,
// and the text each block draws, as the mod lays it out.
//   node docs/pane.mjs [pane-board] [pane-done] [pane-all] [blocks-list] [blocks-order] [pane-clock] [clock-ringing] [pane-checks] [pane-access] [taskfile-p0] [taskfile-all]
//
// The pixel clock's digits are drawn as cells, not font glyphs, so the half
// blocks meet as they do in a terminal.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const COLS = 72
const LINE = 15
const PAD = 9

// The pixel clock's font, as in hooks/blocks/pixel.tsx.
const DIGITS = {
  0: ['█▀█', '█ █', '█▄█'],
  1: ['▀█ ', ' █ ', '▄█▄'],
  2: ['▀▀█', '█▀▀', '█▄▄'],
  3: ['▀▀█', ' ▀█', '▄▄█'],
  4: ['█ █', '▀▀█', '  █'],
  5: ['█▀▀', '▀▀█', '▄▄█'],
  6: ['█▀▀', '█▀█', '█▄█'],
  7: ['▀▀█', '  █', '  █'],
  8: ['█▀█', '█▀█', '█▄█'],
  9: ['█▀█', '▀▀█', '▄▄█'],
  ':': [' ', '▀', '▀'],
}
const pixels = time => [0, 1, 2].map(row => [...time].map(ch => DIGITS[ch][row]).join(' '))

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const CELL = { '▀': 't', '▄': 'b', '█': 'f', ' ': 'e' }
// A run: [text, class]. Class "px" draws pixel cells in the run's colour class.
const run = ([text, cls = '']) =>
  cls.startsWith('px')
    ? `<span class="${cls.slice(3)}">${[...text].map(ch => `<span class="px ${CELL[ch] ?? 'e'}"></span>`).join('')}</span>`
    : `<span class="${cls}">${esc(text)}</span>`
const len = runs => runs.reduce((n, [t]) => n + [...t].length, 0)
// A line: runs on the left, and optionally runs at the right end.
const line = (left = [], right = []) => {
  const gap = right.length ? Math.max(1, COLS - len(left) - len(right)) : 0
  return `<div class="l">${left.map(run).join('')}${' '.repeat(gap)}${right.map(run).join('')}</div>`
}
const blank = () => line([[' ']])
const rule = () => line([[' '], ['─'.repeat(COLS - 2), 'rule']])

// Shown capitalised, as the list draws them; settings keep the lowercase names.
const TICKED = [
  ['Tasks', "who's doing what", true],
  ['From task.md', "what's left in your task file", true],
  ['Clock', 'time, weather and alarms', true],
  ['Timer', 'a countdown, the same on every board', false],
  ['Agents', 'who is connected', false],
]
const PROJECT = [
  ['Branch', "the git branch you're on", true],
  ['Git Changes', 'files changed and not committed yet', true],
  ['CI', 'whether the last GitHub check passed', true],
  ['Pull Requests', 'your open pull requests and reviews', false],
  ['Tests', 'the last test result an agent saved', false],
]
// Only the tick is orange; the name is plain, the description grey.
const tick = ([name, about, on]) => line([['   '], [on ? '[x]' : '[ ]', on ? 'cap' : 'dim'], [` ${name.padEnd(15)}`, on ? '' : 'dim'], [about, 'dim']])
const tabs = (on, note) => [
  line([[' '], ['‹ back to the board', 'press']]),
  blank(),
  line([[' '], ['Blocks', on === 'blocks' ? 'bold' : 'dim'], ['    '], ['Order', on === 'order' ? 'bold' : 'dim'], ['    '], ['Look', 'dim']], note ? [[note, 'dim'], [' ']] : []),
  line([[on === 'blocks' ? ' ━━━━━━' : `${' '.repeat(11)}━━━━━`, 'cap']]),
]

const clockColumn = (time, rows, { ringing } = {}) => {
  const digits = pixels(time)
  return digits.map((d, i) =>
    line([['  '], [d, ringing ? 'px warn' : 'px cap'], ['      '], ...rows[i]]),
  )
}

// A task row: ID, kind in its column, title, and who at the right end.
// A title with a handoff is bold with the headings' arrow (open or folded).
const KIND = { feature: 'feature', bug: 'bug', review: 'review' }
const task = (id, kind, title, who, { warn, handoff, held, take } = {}) =>
  line(
    [['    '], [id, 'dim'], ['  '], [(kind ?? '').padEnd(9), kind ? KIND[kind] : ''], ...(handoff ? [[`${handoff === 'open' ? '▾' : '▸'} ${title}`, 'bold']] : [[title]])],
    [[who, warn ? 'warn' : who === 'you' ? 'bold' : 'dim'], ...(held ? [[` · ${held}`, 'dim']] : []), ...(take ? [[who ? '  ' : ''], [take, 'press']] : [])],
  )
// Under a handoff, lined up with the title's words past its arrow: its
// points, then its facts.
// Two more columns in: the groups sit under the Tasks heading.
const UNDER = ' '.repeat(2 + 2 + 7 + 9 + 2)
const point = text => line([[UNDER], [`· ${text}`, 'dim']])
const fact = (label, value, cls) => line([[UNDER], [label.padEnd(7), 'dim'], [value, cls]])
// A Limits row: label, a 10-cell bar, the figure, then what goes with it.
const bar = (label, pct, after, cls = 'dim') => {
  const n = Math.round(pct / 10)
  return line([['  '], [label.padEnd(10), 'dim'], ['▓'.repeat(n)], ['░'.repeat(10 - n), 'dim'], [`${pct}%`.padStart(5)], ['   '], [after, cls]])
}

// The three pane pictures share one board: its top, In progress, and the
// groups, folded or open.
const heading = (title, count, open) => line([['  '], [`${open ? '▾' : '▸'} ${title}`, 'bold'], [` · ${count}`, 'dim']])
// The panel's title, then the Tasks heading.
// At its right end, what opens it in the browser: blue, as everything to press is.
const title = () => line([['modBOARD', 'okbold'], [' · claude 1', 'dim']], [['open in browser ›', 'press'], [' ']])
// The Tasks heading folds every group, as Limits does; open, each counts its own.
const tasksHead = () => line([['▾ Tasks', 'bold']])
// What waits on a person comes first, under the title (hooks/blocks/needs.tsx).
const need = (id, title, by) => {
  const what = [['  '], ['● ', 'warn'], [`${id} `, 'dim'], [title]]
  const who = [[`stopped partway by ${by}`, 'warn'], ['   '], ['pick up', 'press']]
  const long = [...what, ['   '], ...who].reduce((n, [t]) => n + t.length, 0) > COLS - 2
  // Too long for one line, who stopped and pick up go under the title together.
  return long ? line(what) + line([['    '], ...who]) : line([...what, ['   '], ...who])
}
const NEEDS = [
  line([['  '], ['Needs you', 'bold']]),
  need('T-005', 'Ghost task: settings screen', 'claude 1'),
  blank(),
  need('T-008', 'Fix login redirect', 'codex 1'),
  blank(),
]
const TOP = [
  title(),
  blank(),
  ...NEEDS,
  tasksHead(),
  heading('In progress', 3, true),
  task('T-002', 'feature', 'Set up the database', 'claude 4', { held: '12 m' }),
  task('T-006', 'feature', 'Add dark mode', 'codex 1 · idle', { warn: true }),
  task('T-007', 'review', 'Review T-003: Cache API results', 'claude 2', { held: '3 m' }),
  blank(),
]
const NOT_STARTED = [
  ['T-009', 'feature', 'Add export to CSV'],
  ['T-010', 'feature', 'Mobile layout'],
  ['T-011', 'feature', 'Localise strings'],
  ['T-012', 'feature', 'Add search'],
  ['T-013', null, 'Benchmark the parser'],
  ['T-014', 'bug', 'Fix the error page'],
  ['T-015', 'feature', 'Onboarding tour'],
  ['T-016', 'feature', 'Keyboard shortcuts'],
]
const DONE = [
  ['T-004', 'feature', 'Add a test script', 'claude 4', '8 m'],
  ['T-001', 'feature', 'Add a login page', 'codex 1', '40 m'],
  ['T-003', 'bug', 'Fix the signup form', 'claude 2', '1 h'],
  ['T-017', null, 'Write the README', 'you', '3 h'],
  ['T-018', 'feature', 'Add a favicon', 'codex 1', '1 d'],
]
// The project's task.md: priority, kind (its #tag), item.
const TODO = [
  ['P0', 'bug', 'Fix the signup crash'],
  ['P0', 'feature', 'Rate-limit the login API'],
  ['P0', 'chore', 'Rotate the leaked staging key'],
  ['P1', 'feature', 'Empty states for the inbox'],
  ['P1', 'feature', 'Loading skeletons'],
  ['P2', 'feature', 'Animate the sidebar'],
  ['P2', null, 'Offline mode'],
  ['–', 'feature', 'Dark mode'],
  ['–', null, 'Keyboard shortcuts'],
]
// To do, as hooks/blocks/taskfile.tsx draws it: the heading with the
// count and, open, the priority's button and the tags button;
// every row its priority (under "all" only), then its kind in a column as wide as the longest shown, then the item; under the
// list, the file it came from.
const todo = (tier, { open = true, cols = COLS } = {}) => {
  const items = TODO.filter(([p]) => tier === 'all' || p === tier)
  const head = line([[`${open ? '▾' : '▸'} From TASKS.md`, 'bold'], [open ? (items.length < TODO.length ? ` · ${items.length} of ${TODO.length} open` : ` · ${TODO.length} open`) : ` · ${TODO.length} open · 3 P0`, 'dim'], ...(open ? [['   '], [tier, 'bold'], ['   '], ['all tags', 'bold']] : [])])
  if (!open) return [head]
  const kindW = Math.max(0, ...items.map(([, k]) => k?.length ?? 0)) + 2
  return [
    head,
    ...items.map(([p, kind, item]) => {
      const row = [['  '], ...(tier === 'all' ? [[p.padEnd(4), 'dim']] : []), [(kind ?? '').padEnd(kindW), KIND[kind] ?? 'dim'], [item]]
      const gap = cols - 5 - row.reduce((n, [t]) => n + t.length, 0)
      return line([...row, [' '.repeat(gap)], ['start', 'press']])
    }),
  ]
}
const LIMITS = [
  line([['▾ Limits', 'bold']]),
  bar('Context', 3, 'compact', 'press'),
  blank(),
  bar('5-hour', 21, 'resets 08:00'),
  blank(),
]

const PAGES = {
  'pane-board': [
    ...TOP,
    line([['  '], ['▾ Unfinished', 'bold'], [' · 2', 'dim']]),
    task('T-005', 'feature', 'Ghost task: settings screen', 'claude 1', { warn: true, handoff: 'open', take: 'pick up' }),
    point('layout done in src/settings.tsx'),
    point("saving isn't wired yet"),
    blank(),
    fact('where', 'settings @ 4f2a9c1'),
    fact('path', '~/code/app-settings', 'press'),
    fact('files', 'src/settings.tsx, src/settings.css'),
    fact('check', 'npm test passed at 4f2a9c1'),
    blank(),
    task('T-008', 'bug', 'Fix login redirect', 'codex 1', { warn: true, handoff: 'folded', take: 'pick up' }),
    blank(),
    heading('Ready', 8),
    heading('Done', 6),
    blank(),
    ...todo('P0', { open: false }),
    line([['▸ Limits', 'bold'], [' · context 3% · 5-hour 21%', 'dim']]),
    blank(),
  ],
  'pane-done': [
    ...TOP,
    heading('Unfinished', 2),
    heading('Ready', 8),
    heading('Done', 6, true),
    ...DONE.map(([id, kind, title, who, held]) => task(id, kind, title, who, { held })),
    line([['    '], ['… 1 more', 'press']]),
    blank(),
    ...todo('P0'),
    blank(),
    ...LIMITS,
  ],
  'pane-all': [
    ...TOP,
    heading('Unfinished', 2),
    heading('Ready', 8, true),
    ...NOT_STARTED.map(([id, kind, title]) => task(id, kind, title, '', { take: 'start' })),
    blank(),
    heading('Done', 6),
    blank(),
    ...todo('all'),
    blank(),
    line([['▸ Limits', 'bold'], [' · context 3% · 5-hour 21%', 'dim']]),
    blank(),
  ],
  'blocks-list': [
    ...tabs('blocks', 'saved · Clock on, here and on the page'),
    blank(),
    ...TICKED.map(tick),
    // The groups below, each a row that opens or folds it.
    blank(),
    line([[' '], ['▾ Project', 'bold']]),
    blank(),
    ...PROJECT.map(tick),
    blank(),
    line([[' '], ['▸ Limits', 'bold'], [' · Plan, Context', 'dim']]),
    blank(),
  ],
  'blocks-order': [
    ...tabs('order', 'saved · order changed'),
    blank(),
    ...['Clock', 'Tasks', 'From task.md', 'Project', 'Limits'].map((name, at, all) =>
      line([
        ['   '],
        [`${at + 1} ${name.padEnd(15)}`, at === 0 ? 'capbold' : ''],
        [' '],
        ['[ ▲ ]', at === 0 ? 'dim' : 'capbold'],
        ['   '],
        ['[ ▼ ]', at === all.length - 1 ? 'dim' : 'capbold'],
      ]),
    ),
    blank(),
  ],
  // Under the title, the clock first, as the order puts it, then Tasks.
  'pane-clock': [
    title(),
    blank(),
    line([['✓ ', 'ok'], ['All clear · checked Tasks, CI, Access', 'dim']]),
    blank(),
    line([['▾ Clock', 'bold']]),
    blank(),
    ...clockColumn('09:41', [
      [['☁︎ 24°', 'bold'], ['  Bengaluru', 'dim']],
      [['Partly cloudy · High 27°', 'dim']],
      [['⏰ 18:00 · check the deploy', 'dim'], ['  '], ['clear', 'press']],
    ]),
    blank(),
    tasksHead(),
    line([['  '], ['▾ In progress', 'bold'], [' · 1', 'dim']]),
    task('T-004', 'feature', 'Ship release', 'claude 2', { held: '12 m' }),
    blank(),
    line([['  '], ['▸ Ready', 'bold'], [' · 2', 'dim']]),
    line([['  '], ['▸ Done', 'bold'], [' · 6', 'dim']]),
    blank(),
  ],
  // Your own blocks first, by the names you gave them, then the ready-made ones.
  'pane-checks': [
    line([['▾ Project', 'bold']]),
    ...[
      ['e2e', ['✗ 1 failed, 41 passed · login', 'err']],
      ['deploy', ['✓ live · v0.9.0', 'ok'], [' · not updating since 14:02', 'warn']],
      ['Branch', ['main', 'dim']],
      ['Changes', ['3 modified · 1 untracked', 'dim']],
      ['CI', ['passed', 'ok'], [' · 12 min ago', 'dim']],
      ['PRs', ['2 open · ', 'dim'], ['1 to review', 'warn'], [' · ', 'dim'], ['#41 approved', 'ok']],
      ['Tests', ['passed', 'ok'], [' · npm test · 4 min ago · T-004', 'dim']],
    ].map(([name, ...row]) => line([['  '], [name.padEnd(10), 'dim'], ...row])),
    blank(),
  ],
  // Access opened, under the Needs you that has its reasons and its button.
  'pane-access': [
    title(),
    blank(),
    line([['  '], ['Needs you', 'bold']]),
    line([['  '], ['● ', 'warn'], ['Claude can run 3 risky commands without asking']]),
    ...[['find', 'can also delete files'], ['nohup', 'keeps running after the chat ends'], ['2', 'not a program, so probably a leftover']].map(([name, why]) => line([['    '], [name.padEnd(7)], [why, 'dim']])),
    line([['    '], ['Ask me first ›', 'press']]),
    blank(),
    line([['▾ Access', 'bold'], [' · 1 to fix above · 1 minor', 'dim']]),
    line([['  '], ['● ', 'warn'], ['▸ Claude can run 3 risky commands without asking', 'bold']]),
    blank(),
    line([['  '], ['○ ', 'dim'], ['Codex still trusts 380 folders that are gone', 'dim']]),
    line([['    '], ['Clean up ›', 'press']]),
    blank(),
    line([['  '], ['✓ ', 'ok'], ['Nothing to fix in Gemini and OpenCode', 'dim']]),
    blank(),
    line([['  '], ['Checked by ', 'dim'], ['allowctl', 'ok']]),
    line([['  '], ["It can't check Cursor or Windsurf", 'dim']]),
    blank(),
  ],
  // To do on its own, narrow, for the task.md section.
  'taskfile-p0': [...todo('P0', { cols: 51 }), blank()],
  'taskfile-all': [...todo('all', { cols: 51 }), blank()],
  'clock-ringing': [
    line([['▾ Clock', 'bold']]),
    blank(),
    ...clockColumn(
      '14:02',
      [
        [['☁︎ 24°', 'bold'], ['  Bengaluru', 'dim']],
        [['Partly cloudy · High 27°', 'dim']],
        [['⏰ T-004 done · Ship release', 'warnbold'], ['  '], ['stop', 'okbold']],
      ],
      { ringing: true },
    ),
    blank(),
  ],
}

// The To do pictures are a block alone, narrower and without the pane's ✕.
const NARROW = { 'taskfile-p0': 53, 'taskfile-all': 53 }
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PAGES)
for (const name of names) {
  const lines = PAGES[name]
  const cols = NARROW[name] ?? COLS
  // The pane's own ✕, at the top right, as Claude Code draws it.
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>modboard ${name}</title>
<style>
body{margin:0;background:#262626}
.pane{position:relative;padding:${PAD + 8}px ${PAD}px ${PAD}px;width:${cols}ch;
font:13.5px/${LINE}px Menlo,"SF Mono",monospace;color:#e6e6e6;white-space:pre}
.x{position:absolute;right:6px;top:2px;color:#cfcfcf;font-size:12px}
.l{height:${LINE}px}
.dim{color:#9a9a9a} .bold{font-weight:700;color:#f2f2f2} .ok{color:#5fd068} .okbold{color:#5fd068;font-weight:700}
.cap{color:#F27238} .capbold{color:#F27238;font-weight:700} .warn{color:#f2c200} .warnbold{color:#f2c200;font-weight:700}
.press{color:#6698BF} .rule{color:#6a6a6a} .err{color:#ff6b6b}
.feature{color:#C97BAF} .bug{color:#BE6565} .review{color:#9688BD}
.px{display:inline-block;width:1ch;height:${LINE}px;vertical-align:top}
.px.t{background:linear-gradient(currentColor 50%,transparent 50%)}
.px.b{background:linear-gradient(transparent 50%,currentColor 50%)}
.px.f{background:currentColor}
</style></head><body><div class="pane">${NARROW[name] ? '' : '<span class="x">✕</span>'}${lines.join('')}</div></body></html>`
  const html = path.join(DIR, `${name}.html`)
  fs.writeFileSync(html, page)
  const width = Math.ceil(cols * 8.13 + 2 * PAD)
  const height = lines.length * LINE + 2 * PAD + 8
  execFileSync(
    CHROME,
    ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', `--window-size=${width},${height}`, `--screenshot=${path.join(DIR, `${name}.png`)}`, pathToFileURL(html).href],
    { stdio: 'ignore' },
  )
  fs.rmSync(html)
  console.log(`wrote docs/${name}.png`)
}

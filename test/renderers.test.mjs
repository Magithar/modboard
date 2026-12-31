// Every renderer draws every view (plan 2.7): the widget and the bench page
// (lib/web/board.html), and the text a model or a terminal gets
// (lib/mcp.mjs blocksText). And the widget and the bench are handed exactly
// the same blocks.

import fs from 'node:fs'
import http from 'node:http'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { accessCard, VIEW_TYPES, checkBlock, lineBlock, tasksBlock } from '../lib/block-data.mjs'
import { blocksText, createMcp } from '../lib/mcp.mjs'
import { createBench, listen } from '../lib/serve.mjs'
import { registry } from '../lib/ready-blocks.mjs'

const PAGE = fs.readFileSync(new URL('../lib/web/board.html', import.meta.url), 'utf8')

// The views the page defines: the method names inside `const VIEWS = { … }`.
const pageViews = () => {
  const body = PAGE.slice(PAGE.indexOf('const VIEWS = {'))
  const end = body.indexOf('\n}\n')
  return [...body.slice(0, end).matchAll(/^ {2}(\w+)\(block, body\)/gm)].map(m => m[1])
}

// One block of every view, the way modBOARD makes them.
const SAMPLES = {
  tasks: tasksBlock([{ id: 'T-001', title: 'Fix login', status: 'claimed', claim: { owner: 'codex 1', since: 'x' }, notes: [] }], { me: 'human' }),
  line: lineBlock({ id: 'branch', state: 'ok', text: 'main' }, { title: 'Branch' }),
  clock: lineBlock({ id: 'clock', state: 'ok', text: '14:05' }, { title: 'Clock', type: 'clock' }),
  timer: lineBlock({ id: 'timer', state: 'ok', text: 'a timer, in the board page' }, { title: 'Timer', type: 'timer' }),
  live: lineBlock({ id: 'live', state: 'ok', text: 'claude 1, codex (seen 1 d ago)', agents: [{ name: 'claude 1', lastSeen: '2026-11-28T00:00:00Z', you: true }, { name: 'codex', lastSeen: '2026-11-27T00:00:00Z', you: false }] }, { title: 'Agents', type: 'live' }),
}

test('every view has a sample here, and every sample keeps the contract', () => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), [...VIEW_TYPES].sort())
  for (const b of Object.values(SAMPLES)) assert.deepEqual(checkBlock(b), [], b.id)
})

test('the page draws every view, and no view the contract lacks', () => {
  assert.deepEqual(pageViews().sort(), [...VIEW_TYPES].sort())
})

test('the text renderer draws every view as words, not raw data', () => {
  for (const [type, b] of Object.entries(SAMPLES)) {
    const text = blocksText([b])
    assert.ok(text.length > 0, type)
    assert.doesNotMatch(text, /[{}]/, `${type} fell back to raw data: ${text}`)
  }
  assert.match(blocksText([{ ...SAMPLES.line, type: 'chart', data: { n: 1 } }]), /\{"n":1\}/)
})

test('the words that put an agent to work are the same on the page, in the panel, in setup and in the README', () => {
  const words = 'take the next task on the board and do it'
  const flat = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\s+/g, ' ')
  for (const file of ['lib/web/board.html', 'hooks/blocks/tasks.tsx', 'bin/board.mjs', 'README.md']) assert.ok(flat(file).includes(words), file)
})

test('every ready-made block names a view the renderers draw', () => {
  for (const def of registry()) assert.ok(VIEW_TYPES.includes(def.view), `${def.id}: ${def.view}`)
})

test('the widget and the bench are handed the same blocks', async t => {
  const blocks = Object.values(SAMPLES)
  const read = async () => blocks
  const handle = createMcp({ read, version: '0', html: () => '' })
  const viaMcp = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'board_view', arguments: {} } })).result.structuredContent.blocks

  const server = createBench(read)
  const url = await listen(server, 0)
  t.after(() => server.close())
  const viaBench = await new Promise((resolve, reject) =>
    http.get(`${url}blocks.json`, res => {
      let body = ''
      res.on('data', c => (body += c))
      res.on('end', () => resolve(JSON.parse(body).blocks))
    }).on('error', reject),
  )
  assert.deepEqual(viaMcp, viaBench)
  assert.deepEqual(viaMcp, JSON.parse(JSON.stringify(blocks)))
})

// The page's Access card, run here: its own code, with just enough of a page.
function accessPage() {
  const src = `let copiedId = null; ${PAGE.slice(PAGE.indexOf('// Needs you, above everything:'), PAGE.indexOf('// The priority control.'))}`
  const el = (tag, cls = '', text = '') => ({
    tag, cls, text, kids: [], attrs: {}, dataset: {}, classList: { add() {} },
    append(...k) { this.kids.push(...k) },
    setAttribute(k, v) { this.attrs[k] = v },
    get words() { return [this.text, ...this.kids.map(k => k.words ?? k)].filter(Boolean).join(' ') },
    all(c) { return [...(this.cls.split(' ').includes(c) ? [this] : []), ...this.kids.flatMap(k => k.all?.(c) ?? [])] },
  })
  const saved = {}
  const page = new Function('el', 'stored', 'store', 'redrawNow', `${src}; return { drawAccess }`)(el, () => ({}), (k, v) => (saved[k] = { ...v }), () => {})
  const draw = access => {
    const h2 = el('h2')
    const body = Object.assign(el('section'), { querySelector: () => h2 })
    page.drawAccess(access, body)
    return Object.assign(body, { count: h2.words })
  }
  return { draw, saved }
}

// allowctl status --line --card, its second line.
const CARD = {
  card: 'access', version: 1, unchecked: ['Cursor', 'Windsurf'],
  problems: [
    { agent: 'Claude', id: 'risky-commands', level: 'review', text: 'Claude can run 2 risky commands without asking', detail: 'find and nohup', fix: 'type /permissions in Claude Code' },
    { agent: 'Codex', id: 'gone-folders', level: 'tidy', text: 'Codex still trusts 9 folders that are gone', detail: '', fix: "remove them from Codex's config.toml" },
  ],
  agents: [
    { name: 'Claude', facts: [{ label: 'Commands', text: 'ls, find and nohup' }, { label: 'Web', text: 'any website' }] },
    { name: 'Codex', facts: [] },
    { name: 'Gemini', facts: [{ label: 'Files', text: 'asks first' }] },
    { name: 'OpenCode', facts: [{ label: 'Files', text: 'blocked' }] },
  ],
}

test("a card's data passes as text, to a limit, and anything else is no card", () => {
  const { card: _c, version: _v, ...data } = CARD
  assert.deepEqual(accessCard(JSON.stringify(CARD)), data)
  const but = more => JSON.stringify({ card: 'access', version: 1, problems: [], agents: [], ...more })
  const withTidy = tidy => accessCard(but({ problems: [{ agent: 'A', id: 'x', level: 'tidy', text: 't', tidy }] })).problems[0].tidy
  assert.deepEqual([withTidy(true), withTidy('yes'), withTidy(undefined)], [true, undefined, undefined])
  // The commands Ask me first offers: all of them read, or none.
  // allowctl's count of commands it has no name for, in words anyone can read.
  const said = detail => accessCard(but({ problems: [{ agent: 'A', id: 'x', level: 'review', text: 't', detail }] })).problems[0].detail
  assert.equal(said("find, nohup and one allowctl can't name"), 'find, nohup and 1 other')
  assert.equal(said("find and 3 allowctl can't name"), 'find and 3 others')
  assert.equal(said("one allowctl can't name"), '1 unnamed command')
  assert.equal(said("2 allowctl can't name"), '2 unnamed commands')
  assert.equal(said('find and nohup'), 'find and nohup')
  const withAsk = ask => accessCard(but({ problems: [{ agent: 'A', id: 'x', level: 'review', text: 't', ask }] })).problems[0].ask
  const find = { name: 'find', why: 'can also delete files', ids: ['5729153b93bd', '356e3b753c48'] }
  assert.deepEqual(withAsk([find, { ...find, why: undefined, extra: 1 }]), [find, { ...find, why: '' }])
  for (const no of [undefined, [], 'x', ['5729153b93bd'], [find, { ...find, name: '' }], [{ ...find, ids: [] }], [{ ...find, ids: ['5729153b93bd', '--force'] }], [null]]) assert.equal(withAsk(no), undefined)
  assert.deepEqual(accessCard(but()), { problems: [], agents: [], unchecked: [] })
  // A problem it can't read is no card, never a card that says all is well.
  for (const no of ['', 'main', '{', 'null', '[]', but({ card: 'other' }), but({ version: 2 }), but({ problems: undefined }), but({ agents: 1 }), but({ agents: [null] }), but({ problems: [{}] }), but({ problems: ['x'] })])
    assert.equal(accessCard(no), null, no)
  const odd = accessCard(but({ extra: 1, unchecked: [1, 'x'.repeat(99)], agents: Array(50).fill({ name: 'A', html: '<b>', facts: [{ label: 'L', text: { no: 1 } }, null] }), problems: [{ agent: 'A', level: 'fine', text: 'h'.repeat(999) }] }))
  assert.equal(odd.agents.length, 12)
  assert.deepEqual(odd.agents[0], { name: 'A', facts: [] })
  assert.deepEqual(odd.problems, [{ agent: 'A', id: '', level: 'review', text: 'h'.repeat(160), detail: '', fix: '' }])
  assert.deepEqual(odd.unchecked, ['x'.repeat(40)])
  assert.equal('access' in lineBlock({ id: 'x', state: 'ok', text: 'main' }).data, false)
})

test('the Access card gives each problem its fix, and the rest one line', () => {
  const page = accessPage()
  const draw = (more = {}) => page.draw({ ...accessCard(JSON.stringify(CARD)), ...more })
  const row = i => draw().all('fix')[i]
  assert.equal(draw().count, '1 to fix')
  assert.equal(draw({ problems: CARD.problems.slice(1) }).count, '1 minor issue')
  assert.equal(row(0).words, 'Claude can run 2 risky commands without asking find and nohup')
  // Its fix is the one Needs you has, to press; one the page can't help with is said.
  assert.deepEqual(draw().all('press').map(b => b.words), ['Copy /permissions ›'])
  assert.match(row(1).words, /Fix: {2}remove them from Codex's config\.toml$/)
  assert.equal(row(0).all('sdot')[0].attrs['aria-label'], 'fix soon')
  // A minor one has a hollow dot; with no facts, there is nothing to press.
  assert.equal(row(1).all('sdot')[0].cls, 'sdot none')
  assert.equal(row(1).tag, 'div')
  assert.equal(row(2).words, '✓ Gemini and OpenCode are fine')
  assert.equal(draw().all('agent-facts').length, 0)
  row(0).onclick()
  assert.deepEqual(page.saved['modboard.access'], { 'Claude risky-commands': true })
  assert.equal(row(0).attrs['aria-expanded'], 'true')
  assert.equal(draw().all('agent-facts')[0].words, 'Commands ls, find and nohup Web any website')
  row(0).onclick()
  row(2).onclick()
  assert.equal(draw().all('agent-facts')[0].words, 'Gemini Files asks first OpenCode Files blocked')
  row(2).onclick()
  // What wasn't checked is on hover, not on the card.
  assert.equal(draw().all('card-foot')[0].words, 'Checked by  allowctl')
  assert.equal(draw().all('brand')[0].words, 'allowctl')
  assert.equal(draw().all('card-foot')[0].title, 'Not checked: Cursor, Windsurf')
  // Nothing to fix says so, on the title line.
  const calm = draw({ problems: [] })
  assert.equal(calm.count.trim(), '✓  nothing to fix')
  // One line: nothing to open, nothing to press.
  assert.deepEqual([calm.kids.length, calm.all('fix').length], [0, 0])
  assert.match(page.draw({ problems: [], agents: [], unchecked: [] }).words, /^No agents here that allowctl can check/)
})

// The page's Tasks card, run here the same way.
function tasksPage() {
  const groups = PAGE.slice(PAGE.indexOf('// The Tasks groups:'), PAGE.indexOf("// The project's own task file, as"))
  const view = PAGE.slice(PAGE.indexOf('  tasks(block, body) {'), PAGE.indexOf('  line(block, body) {'))
  const el = (tag, cls = '', text = '') => ({
    tag, cls: cls ?? '', text, kids: [], attrs: {}, dataset: {}, classList: { add() {} },
    append(...k) { this.kids.push(...k.map(x => (typeof x === 'object' ? x : el('text', '', String(x))))) },
    setAttribute(k, v) { this.attrs[k] = v },
    get words() { return [this.text, ...this.kids.map(k => k.words)].filter(Boolean).join(' ') },
    all(c) { return [...(this.cls.split(' ').includes(c) ? [this] : []), ...this.kids.flatMap(k => k.all(c))] },
  })
  const page = new Function(
    'el', 'localStorage', 'redrawNow', 'act', 'note', 'adding', 'actionButton', 'addButton', 'sayButton',
    `let noteKept, busy = false; ${groups}; return { ${view} }`,
  )(el, { getItem: () => null, setItem() {} }, () => {}, () => {}, null, null, a => el('button', 'act', a.label), () => el('button', 'add', '+ Add task'), () => el('button', 'act', 'Copy'))
  return block => {
    const h2 = el('h2', '', 'Tasks')
    const body = Object.assign(el('section'), { querySelector: () => h2 })
    page.tasks(block, body)
    return Object.assign(body, { h2 })
  }
}

test('the Tasks card leads with what is ready, and says waiting only of what waits', () => {
  const now = Date.now()
  const ago = min => new Date(now - min * 60_000).toISOString()
  const block = tasksBlock(
    [
      { id: 'T-001', title: 'Login', status: 'claimed', labels: ['kind=bug'], claim: { owner: 'claude 2', since: ago(8), expiresAt: ago(-60) }, notes: [] },
      { id: 'T-002', title: 'Codex', status: 'todo', notes: [] },
      { id: 'T-003', title: 'Release', status: 'todo', waitingOn: ['T-001'], notes: [] },
      { id: 'T-004', title: 'Shipped', status: 'done', notes: [{ by: 'claude 1', at: ago(9), text: 'VERIFIED: x' }] },
    ],
    { me: 'human', agents: [{ name: 'claude 1', lastSeen: ago(0) }, { name: 'claude 2', lastSeen: ago(0) }] },
  )
  const draw = tasksPage()
  const card = draw(block)
  // Each heading counts its own: no totals to say it twice.
  assert.equal(card.all('counts').length, 0)
  assert.deepEqual(card.all('group').map(g => g.words), ['In progress 1', 'Ready 1', 'Waiting 1', 'Done 1'])
  // Done is folded; the rest is open, each task with its ID and kind under it.
  assert.deepEqual(card.all('task').map(t => t.words), ['Login T-001 · bug claude 2 · 8 m', 'Codex T-002', 'Release T-003 waits on T-001'])
  // Adding is on the title line and nowhere else, whatever the groups are.
  const without = (tasks, done) => draw({ ...block, data: { ...block.data, tasks: block.data.tasks.filter(tasks), ...(done ? {} : { done: [], counts: { ...block.data.counts, done: 0 } }) } })
  for (const c of [card, without(t => t.id !== 'T-002', true), without(t => t.id !== 'T-002', false)]) {
    assert.equal(c.h2.words, 'Tasks + Add task')
    assert.doesNotMatch(c.words, /Add task/)
  }
  // Who is working is on each task; an agent holding none is the Agents card's to show.
  assert.equal(card.h2.words, 'Tasks + Add task')
  assert.match(card.words, /claude 2/)
  assert.doesNotMatch(card.words, /claude 1|open/)
  // Agents have worked here, so nobody is told how to begin.
  assert.equal(card.all('tell').length, 0)
})

test('until an agent has worked, the words that put one to work are under what is ready', () => {
  const draw = tasksPage()
  const ready = [{ id: 'T-001', title: 'Login', status: 'todo', notes: [] }]
  const card = draw(tasksBlock(ready, { me: 'human' }))
  assert.deepEqual(card.all('tell').map(t => t.words), ['Tell your agent:  take the next task on the board and do it Copy'])
  // With nothing ready for it to take, they aren't said.
  const taken = [{ id: 'T-001', title: 'Login', status: 'claimed', claim: { owner: 'human', since: new Date().toISOString() }, notes: [] }]
  assert.equal(draw(tasksBlock(taken, { me: 'human' })).all('tell').length, 0)
})

test('the clock, its alarms and their picker tell the time one way, without seconds', () => {
  const src = PAGE.slice(PAGE.indexOf('const time12 = at'), PAGE.indexOf('let ringing = null'))
  const say = hour12 => new Function('Intl', `${src}; return clockTime`)({ DateTimeFormat: class { resolvedOptions() { return { hour12 } } } })
  assert.deepEqual(['07:30', '19:05', '00:00'].map(say(false)), ['07:30', '19:05', '00:00'])
  assert.deepEqual(['07:30', '19:05', '00:00'].map(say(true)), ['7:30 AM', '7:05 PM', '12:00 AM'])
  // Nothing after it picks its own format, and the clock has no seconds.
  const after = PAGE.slice(PAGE.indexOf('let ringing = null'))
  assert.doesNotMatch(after, /time12\(/)
  assert.doesNotMatch(after.slice(after.indexOf('function tick()'), after.indexOf("'.tick-date'")), /getSeconds/)
  assert.match(after, /!HOUR12 \? timeWheel\(Array\.from\(\{ length: 24 \}/)
})

test('the Weather card: Change by the title, the last reading kept with its age, and which city', () => {
  const src = PAGE.slice(PAGE.indexOf('function drawWeather(w, body) {'), PAGE.indexOf('// A map pin, for the place.'))
  const from = PAGE.indexOf('function placePicker() {')
  const picker = PAGE.slice(from, PAGE.indexOf('// first: there is no place yet.', from))
  const el = (tag, cls = '', text = '') => ({
    tag, cls: cls ?? '', textContent: text, kids: [], classList: { add() {} }, setAttribute() {}, addEventListener() {},
    append(...k) { this.kids.push(...k) }, get children() { return this.kids }, get lastChild() { return this.kids.at(-1) }, querySelector(t) { return this.kids.find(k => k.tag === t) },
    all() { return [this, ...this.kids.flatMap(k => k.all())] },
  })
  const draw = (data, more = {}, writes = true) => {
    const body = el('section')
    body.append(el('h2', '', 'Weather'))
    new Function('el', 'setPlace', 'PIN', 'heldFor', `let placeDraft = null; let placeFocus; const redrawNow = () => {}; ${src}; return drawWeather`)(el, writes ? () => {} : null, () => el('svg'), () => '40 m')({ data, ...more }, body)
    return body.all().map(n => n.textContent).filter(Boolean)
  }
  const text = '☾ 27° clear · H 30° · Chennai'
  assert.deepEqual(draw({ state: 'ok', text, place: 'Chennai' }), ['Weather', 'Change', 'Chennai', '27°', '☾', 'Clear', 'High 30°'])
  assert.deepEqual(draw({ state: 'ok', text, place: 'Chennai', stale: { at: 'x', why: 'offline' } }).at(-1), 'Offline · read 40 min ago')
  // Never read: still whose weather it would be, and a way to change it.
  assert.deepEqual(draw({ state: 'offline', text: 'offline', place: 'Chennai' }, { status: 'error', error: 'offline' }), ['Weather', 'Change', 'Chennai', 'Offline'])
  assert.match(PAGE, /block\.status === 'error' && !\(block\.id === 'weather' && block\.data\?\.place\)/, 'and the page lets the card draw it')
  // No place: the two ways to give one, and nothing to change.
  assert.deepEqual(draw({ state: 'empty', text: 'no place set' }), ['Weather', 'No place yet', 'Show the weather where you are.', 'Use my location', 'Type a city'])
  assert.ok(!draw({ state: 'ok', text, place: 'Chennai' }, {}, false).includes('Change'))
  // More than one Springfield: each by where it is; a press sends that one.
  const sent = []
  const choices = [{ name: 'Springfield, Missouri', where: 'Missouri, United States', latitude: 37, longitude: -93 }, { name: 'Springfield, Illinois', where: 'Illinois, United States', latitude: 39, longitude: -89 }]
  const list = new Function('el', 'setPlace', 'placeChoices', `let placeDraft = 'Springfield'; const redrawNow = () => {}; ${picker}; return placePicker()`)(el, async a => (sent.push(a), true), choices)
  assert.deepEqual(list.all().map(n => n.textContent).filter(Boolean), ['Which Springfield?', 'Missouri, United States', 'Illinois, United States', 'Cancel'])
  list.all().find(n => n.textContent.startsWith('Illinois')).onclick()
  assert.deepEqual(sent, [{ place: '39,-89', name: 'Springfield, Illinois' }])
})

// The Timer card, on elements that keep only what it says and does.
function timerCard({ timer = null, call, writes = true } = {}) {
  const src = PAGE.slice(PAGE.indexOf('const timers = {}'), PAGE.indexOf("// Each timer's end this page saw coming"))
  const el = (tag, cls = '', text = '') => ({
    tag, cls: cls ?? '', textContent: text, kids: [], dataset: {}, setAttribute() {}, addEventListener(k, f) { this[`on${k}`] = f }, focus() {}, contains: () => false,
    append(...k) { this.kids.push(...k) }, replaceChildren(...k) { this.kids = k },
    all(t) { return this.kids.flatMap(k => [...(k.tag === t ? [k] : []), ...k.all(t)]) },
  })
  const said = []
  const alarmCall = writes ? async args => call?.(args) ?? { ok: true } : null
  const make = new Function('el', 'document', 'alarmCall', 'say', 'tick', `${src}; return { timers, fillTimer, minutesOf }`)
  const box = el('div')
  box.dataset.timer = 'timer'
  const card = make(el, { activeElement: null }, alarmCall, text => said.push(text), () => card.fillTimer(box))
  card.timers.timer = timer
  card.fillTimer(box)
  const buttons = () => box.all('button').map(b => b.textContent)
  return { ...card, box, said, buttons, press: label => box.all('button').find(b => b.textContent === label).onclick() }
}

test('the Timer card offers only what its timer can do now', async () => {
  const now = Date.now()
  assert.deepEqual(timerCard().buttons(), ['5 min', '15 min', '25 min', 'Other'])
  // Running: no length to press, so none can replace it by accident.
  const running = timerCard({ timer: { endsAt: now + 60_000, min: 25, note: 'the build' } })
  assert.deepEqual(running.buttons(), ['Stop'])
  assert.deepEqual(running.box.kids.map(k => k.cls), ['big tick-timer', 'muted timer-note', 'timer-row'])
  // With no note, no empty line for one.
  assert.deepEqual(timerCard({ timer: { endsAt: now + 60_000, min: 25 } }).box.kids.map(k => k.cls), ['big tick-timer', 'timer-row'])
  // Up: Clear, and the lengths are back.
  const up = timerCard({ timer: { endsAt: now - 1000, min: 25 } })
  assert.deepEqual(up.buttons(), ['Clear'])
  up.press('Clear')
  assert.deepEqual(up.buttons(), ['5 min', '15 min', '25 min', 'Other'])
  // A still snapshot only shows.
  assert.deepEqual(timerCard({ writes: false }).box.kids.map(k => k.textContent), ['No timer running'])
  assert.deepEqual(timerCard({ writes: false, timer: { endsAt: now + 60_000, min: 25 } }).buttons(), [])
})

test('Other on the Timer card asks how many minutes, and says what it takes', () => {
  const asked = []
  const c = timerCard({ call: args => void asked.push(args) })
  c.press('Other')
  assert.deepEqual(c.buttons(), ['Cancel', 'Start'])
  c.press('Cancel')
  assert.deepEqual(c.buttons(), ['5 min', '15 min', '25 min', 'Other'])
  c.press('Other')
  const [form] = c.box.all('form')
  const [input] = c.box.all('input')
  const submit = value => ((input.value = value), form.onsubmit({ preventDefault() {} }))
  submit('soon')
  assert.deepEqual(asked, [])
  assert.ok(c.box.all('div').some(d => d.textContent === 'A whole number, 1 to 600'))
  submit('40')
  assert.deepEqual(asked, [{ timer: 40 }])
  assert.deepEqual(c.buttons(), ['Stop'])
  assert.deepEqual(['1', '600', ' 40 ', '0', '601', '2.5', '', 'soon'].map(c.minutesOf), [1, 600, 40, null, null, null, null, null])
})

test('a timer that could not be saved is put back, and says why', async () => {
  const c = timerCard({ call: () => ({ ok: false, said: 'the alarms and timer are busy; try again' }) })
  c.press('25 min')
  assert.deepEqual(c.buttons(), ['Stop'])
  await new Promise(r => setTimeout(r))
  assert.deepEqual(c.buttons(), ['5 min', '15 min', '25 min', 'Other'])
  assert.deepEqual(c.said, ['the alarms and timer are busy; try again'])
})

test('the Agents card is one line each in name order, and a quiet one says when it was seen', () => {
  const cut = (from, to) => PAGE.slice(PAGE.indexOf(from), PAGE.indexOf(to, PAGE.indexOf(from)))
  const el = (tag, cls = '', text = '') => ({ cls, text, kids: [], append(...k) { this.kids.push(...k) }, get words() { return [this.text, ...this.kids.map(k => k.words)].filter(Boolean).join(' ') } })
  const ago = cut('function heldFor(since) {', '\n}\n') + '\n}\n'
  const draw = new Function('el', `const ACTIVE_MS = 90_000; ${ago}; return ({ ${cut('  live(block, body) {', '  tasks(block, body) {')} }).live`)(el)
  const seen = min => new Date(Date.now() - min * 60_000).toISOString()
  const body = el('section')
  draw({ data: { agents: [{ name: 'codex 1', lastSeen: seen(4) }, { name: 'claude 10', lastSeen: seen(0) }, { name: 'claude 2', lastSeen: seen(1), you: true }] } }, body)
  assert.deepEqual(body.kids[0].kids.map(k => k.words), ['● claude 2 (you)', '● claude 10', '○ codex 1 seen 4 m ago'])
})

// Yellow on the page means something needs you, so work in progress isn't.
test('Project: changes are a plain dot, clean is green, and what waits on you is yellow', () => {
  const src = PAGE.slice(PAGE.indexOf('function projectDot('), PAGE.indexOf('function projectDot(') + PAGE.slice(PAGE.indexOf('function projectDot(')).indexOf('\n}\n') + 3)
  const dot = new Function('WARN', 'toneOf', `${src}; return projectDot`)(new Set(['offline']), () => '')
  const of = (id, text) => dot({ id, status: 'ready', data: { state: 'ok' } }, text)
  assert.deepEqual([of('changes', '68 modified · 15 untracked'), of('changes', 'clean'), of('prs', '1 to review'), of('ci', 'failure · CI')], ['plain', 'good', 'warn', 'bad'])
})

// A redraw during a save draws the buttons off; only setBusy puts them back on.
test('nothing on the page sets busy but setBusy', () => {
  assert.deepEqual(PAGE.match(/\bbusy = [^=].*/g), ['busy = false', 'busy = on'])
})

// Needs you says the same on the page as in the Claude Code panel.
test('Needs you on the page: the panel\'s limit, its words, and a fix to press', async () => {
  const src = PAGE.slice(PAGE.indexOf('// Needs you, above everything:'), PAGE.indexOf('// Which rows are open on the Access card.'))
  const el = (tag, cls = '', text = '') => ({
    tag, cls, text, kids: [], dataset: {},
    append(...k) { this.kids.push(...k) },
    replaceChildren(...k) { this.kids = k },
    setAttribute() {},
    get words() { return [this.text, ...this.kids.map(k => k.words ?? k)].filter(Boolean).join(' ') },
    all(c) { return [...(this.cls.split(' ').includes(c) ? [this] : []), ...this.kids.flatMap(k => k.all?.(c) ?? [])] },
  })
  const box = el('section')
  let clipboard = async () => {}
  const said = []
  const draw = new Function('el', 'document', 'copyText', 'say', 'redrawNow', 'setTimeout', 'nameOf', `let copiedId = null; ${src}; return drawNeeds`)(
    el, { getElementById: () => box }, text => clipboard(text), (...a) => said.push(a), () => {}, () => {}, who => (who === 'human' ? 'you' : who))
  const access = fix => ({ kind: 'access', level: 'review', text: 'risky', detail: 'find', fix })
  const task = n => ({ kind: 'task', level: 'review', id: `T-00${n}`, text: 'half done', by: 'codex 1' })
  draw({ items: [access('type /permissions in Claude Code'), ...[1, 2, 3, 4, 5].map(task)], checked: [] })
  assert.equal(box.all('need').length, 4)
  // A button beside the words; what to do next shows once it is pressed.
  assert.equal(box.all('press').length, 0)
  assert.equal(box.all('need')[0].words, 'risky find Copy /permissions')
  assert.equal(box.all('how').length, 0)
  assert.equal(box.kids.at(-1).words, '… 2 more unfinished')
  // Pressed, it says so itself; only a copy that failed is said in a pop-up.
  const risky = { items: [access('type /permissions in Claude Code')], checked: [] }
  clipboard = async () => { throw new Error('no') }
  await box.all('act')[0].onclick()
  assert.deepEqual(said, [["couldn't copy here; type /permissions in Claude Code", 'error']])
  const copied = []
  clipboard = async text => copied.push(text)
  await box.all('act')[0].onclick()
  draw(risky)
  assert.deepEqual([copied, said.length, box.all('need')[0].words], [['/permissions'], 1, 'risky Now paste it in Claude Code ✓ Copied'])
  // Until an agent has picked up a handoff, the words that have one do it, and a button that copies them.
  const teach = { items: [{ ...task(1), say: 'pick up T-001 from its handoff' }, task(2)], checked: [] }
  draw(teach)
  assert.deepEqual(box.all('need').map(n => n.words), ['T-001 half done stopped partway by codex 1 Tell your agent:  pick up T-001 from its handoff Copy', 'T-002 half done stopped partway by codex 1'])
  await box.all('act')[0].onclick()
  draw(teach)
  assert.equal(copied.at(-1), 'pick up T-001 from its handoff')
  assert.equal(box.all('act')[0].words, '✓ Copied')
  // The panel's own words and limit, so a change there is made here too.
  const panel = fs.readFileSync(new URL('../hooks/blocks/needs.tsx', import.meta.url), 'utf8') + fs.readFileSync(new URL('../hooks/blocks/access.tsx', import.meta.url), 'utf8')
  for (const words of ['const SHOWN = 3', 'more unfinished', 'stopped partway', "'Copy /permissions'"]) assert.ok(panel.includes(words), words)
  // A fix the page can't help with is said.
  draw({ items: [access("remove it from Codex's config.toml")], checked: [] })
  assert.equal(box.all('how')[0].words, "Fix: remove it from Codex's config.toml")
  // An outline, its edge red with anything urgent in it; and why it can't be moved.
  assert.equal(box.className, '')
  assert.match(box.kids[0].title, /Always first/)
  draw({ items: [task(1), { ...access(''), level: 'high' }], checked: [] })
  assert.equal(box.className, 'urgent')
  draw({ items: [], checked: ['Tasks'] })
  assert.equal(box.className, 'clear')
})

// The desktop app's browser pane refuses the clipboard API.
test('copying falls back to a selection where the clipboard is refused, and throws when both are', async () => {
  const src = PAGE.slice(PAGE.indexOf('async function copyText('), PAGE.indexOf('// Under an unfinished task:'))
  const run = async (api, exec) => {
    const did = []
    const t = { style: {}, select: () => did.push(`old ${t.value}`), remove: () => did.push('gone') }
    const copyText = new Function('el', 'document', 'navigator', `${src}; return copyText`)(
      () => t,
      { body: { append() {} }, execCommand: () => exec, activeElement: { focus: () => did.push('back') } },
      { clipboard: { writeText: async text => { if (!api) throw new Error('denied'); did.push(`new ${text}`) } } },
    )
    await copyText('x').catch(e => did.push(e.message))
    return did
  }
  assert.deepEqual(await run(true, true), ['new x'])
  assert.deepEqual(await run(false, true), ['old x', 'gone', 'back'])
  assert.deepEqual(await run(false, false), ['old x', 'gone', 'back', 'copy refused'])
})

// A folded Limits card: one agent's two fullest on a line, or a line for each agent.
test('a folded Limits card gives each agent its own line, without dots', () => {
  const src = PAGE.slice(PAGE.indexOf('// The cards that fold to one line.'), PAGE.indexOf('// Its title, a button that opens and folds it.'))
  const el = (tag, cls = '', text = '') => ({ cls, kids: [text], append(...k) { this.kids.push(...k) }, classList: { add(c) { this.has = c } } })
  const words = n => (typeof n === 'string' ? n : n.kids.map(words).join('')).replaceAll('\u00a0', ' ').replaceAll('\u2011', '-')
  const { briefOf } = new Function('el', 'groupsPick', `${src}; return { briefOf }`)(el, {})
  const read = (...meters) => {
    const out = briefOf({ id: 'limits', data: { meters: meters.map(([agent, label, percent]) => ({ agent, label, percent })) } })
    return [out.classList.has, out.kids.filter(k => typeof k !== 'string').map(words)]
  }
  assert.deepEqual(read(['Claude', '5-hour limit', 2], ['Claude', 'weekly limit', 67]), [undefined, ['weekly 67% ·', '5-hour 2%']])
  // Each agent's fullest, the fullest agent first; one agent's two never hide another's.
  assert.deepEqual(read(['Claude', '5-hour limit', 40], ['Claude', 'weekly limit', 67], ['Codex', 'weekly limit', 5], ['Antigravity', 'Gemini · weekly limit', 75]),
    ['each', ['Antigravity Gemini weekly 75%', 'Claude weekly 67%', 'Codex weekly 5%']])
  // Nothing read: it says so folded too, and who fills it is on hover.
  const none = briefOf({ id: 'limits', data: { state: 'empty', text: 'no reading yet' } })
  assert.equal(none.textContent, 'no reading yet')
  assert.match(none.title, /^Updates as you use Claude Code/)
})

// Done: the five just finished, a line each; the rest is a press away.
test('Done opens to five one-line tasks, and Show more has the rest', () => {
  const src = PAGE.slice(PAGE.indexOf('function heldFor('), PAGE.indexOf('// Who a row is about;')) + PAGE.slice(PAGE.indexOf('// A finished task is one line:'), PAGE.indexOf('function taskRow('))
  const el = (tag, cls = '', text = '') => ({ cls, text, kids: [], dataset: {}, append(...k) { this.kids.push(...k) } })
  let drawn = 0
  const drawDone = new Function('el', 'redrawNow', `${src}; return drawDone`)(el, () => drawn++)
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const done = Array.from({ length: 20 }, (_, i) => ({ id: `T-${i}`, title: `Task ${i}`, kind: i ? null : 'bug', by: i === 1 ? null : 'codex 1', at: i === 2 ? null : at }))
  const draw = (list = done, total = 35) => {
    const rows = el('div')
    drawDone(list, total, rows)
    return rows.kids
  }
  const five = draw()
  assert.deepEqual(five.map(r => r.cls), [...Array(5).fill('task'), 'muted more'])
  assert.deepEqual(five.slice(0, 3).map(r => r.kids[1].text), ['codex 1 · 3 d', '3 d', 'codex 1'])
  assert.equal(five[0].kids[0].title, 'T-0 · bug · Task 0')
  const end = rows => rows.at(-1).kids.map(k => k.text ?? k)
  assert.deepEqual(end(five), ['5 of 35', ' · ', 'Show more ›'])
  five[5].kids[2].onclick()
  const all = draw()
  assert.equal(drawn, 1)
  assert.equal(all.filter(r => r.cls === 'task').length, 20)
  assert.deepEqual(end(all), ['20 of 35', ' · ', 'Show less'])
  // The page is sent only the newest: where the rest are is on hover.
  assert.match(all.at(-1).kids[0].title, /board list --all/)
  // Five or fewer: nothing to press.
  assert.deepEqual(draw(done.slice(0, 5), 5).map(r => r.cls), Array(5).fill('task'))
})

// Which cards fold, and what a folded one still says.
test('Access starts folded while Needs you has it, and open when nothing else shows it', () => {
  const src = PAGE.slice(PAGE.indexOf('// The cards that fold to one line.'), PAGE.indexOf('// Its title, a button that opens and folds it.'))
  const el = (tag, cls, text = '') => ({ textContent: text, append() {} })
  const page = new Function('el', 'groupsPick', `${src}; return { folds, cardOpen, briefOf }`)
  const { folds, cardOpen, briefOf } = page(el, {})
  const block = (...levels) => ({ id: 'access', data: { access: { problems: levels.map(level => ({ level })) } } })
  assert.deepEqual([folds(block('review')), cardOpen(block('review')), briefOf(block('review')).textContent], [true, false, '1 to fix'])
  assert.deepEqual([cardOpen(block('high', 'tidy')), briefOf(block('high', 'tidy')).textContent], [false, '1 to fix'])
  assert.deepEqual([briefOf(block('tidy')).textContent, briefOf(block('tidy', 'tidy')).textContent], ['1 minor issue', '2 minor issues'])
  assert.equal(cardOpen(block('tidy')), true)
  // Nothing to fix is one line already, and a block of your own is no card.
  assert.deepEqual([folds(block()), folds({ id: 'access', data: { text: 'fine' } })], [false, false])
  // As you left it, after that.
  assert.equal(page(el, { 'card:access': true }).cardOpen(block('review')), true)
})

// If it's a card, it moves (lib/web/board.html newOrder): the order saved.
test('moving a card saves the whole order, Tasks in it, and keeps what is on but not shown', () => {
  const src = PAGE.slice(PAGE.indexOf('// The order to save after a move.'), PAGE.indexOf('// Moving blocks on the board itself, like widgets'))
  const newOrder = new Function(`${src}; return newOrder`)()
  const on = ['ci', 'todo', 'clock']
  assert.deepEqual(newOrder(on, ['tasks', 'ci', 'todo', 'clock'], ['ci', 'tasks', 'todo', 'clock']), ['ci', 'tasks', 'todo', 'clock'])
  // Tasks is second already; another card moves past it.
  assert.deepEqual(newOrder(on, ['ci', 'tasks', 'todo', 'clock'], ['ci', 'clock', 'tasks', 'todo']), ['ci', 'clock', 'tasks', 'todo'])
  // todo has nothing to say, so it isn't shown: it stays on.
  assert.deepEqual(newOrder(on, ['tasks', 'ci', 'clock'], ['ci', 'clock', 'tasks']).sort(), ['ci', 'clock', 'tasks', 'todo'])
})

test('the task file card: no kind with nothing, and no priority repeated on every row', () => {
  const src = PAGE.slice(PAGE.indexOf('function drawTodo(block, body)'), PAGE.indexOf('// The cards that fold to one line.'))
  const el = (tag, cls = '', text = '') => ({
    cls: cls ?? '', text, kids: [], dataset: {}, style: { setProperty() {} }, setAttribute(k, v) { this[k] = v }, append(...k) { this.kids.push(...k) }, querySelector: () => null,
    all(c) { return this.kids.flatMap(k => (k.cls === undefined ? [] : [...(k.cls.split(' ').includes(c) ? [k] : []), ...k.all(c)])) },
  })
  const items = [['Login loops', 0, 'bug'], ['Export', 1, 'feature'], ['Runner', 2, 'chore'], ['Someday', null, null]].map(([text, priority, kind]) => ({ text, priority, kind, depth: 0 }))
  const render = (pick, list, act = null, groupsPick = {}, just = []) => {
    const body = el('div')
    new Function('el', 'todoPick', 'store', 'redrawNow', 'todoSegment', 'KIND_COLOR', 'act', 'busy', 'groupsPick', 'keepGroups', 'document', 'just', 'addedId', `${src}; for (const id of just) justAdded.set(id, Infinity); return drawTodo`)(el, pick, () => {}, () => {}, () => el('div', 'todo-seg'), {}, act, false, groupsPick, () => {}, { querySelectorAll: () => [], querySelector: () => null, body: null, activeElement: null }, just, () => null)({ data: { items: list } }, body)
    return body
  }
  // Long enough to be worth filtering.
  const long = [...items, ...['a', 'b', 'c'].map(text => ({ text, priority: 3, kind: null, depth: 0 }))]
  const draw = pick => {
    const body = render(pick, long)
    return { kinds: (body.all('todo-kinds')[0]?.kids ?? []).map(b => b.text), marks: body.all('p').map(p => p.text), titles: body.all('t').map(t => t.text) }
  }
  assert.deepEqual(draw({ tier: 'all' }), { kinds: ['Bug', 'Chore', 'Feature'], marks: ['P0', 'P1', 'P2', '–', 'P3', 'P3', 'P3'], titles: ['Login loops', 'Export', 'Runner', 'Someday', 'a', 'b', 'c'] })
  assert.deepEqual(draw({ tier: 0 }), { kinds: ['Bug'], marks: [], titles: ['Login loops'] })
  // The one picked stays, though this priority has none: it switches it off.
  assert.deepEqual(draw({ tier: 0, kind: 'chore' }), { kinds: ['Bug', 'Chore'], marks: [], titles: [] })

  // Six or fewer: just the items, unless a filter is already picked.
  const bare = pick => [render(pick, items).all('todo-seg').length, render(pick, items).all('todo-kinds').length]
  assert.deepEqual([bare({}), bare({ tier: 0 }), bare({ kind: 'bug' })], [[0, 0], [1, 1], [1, 1]])

  // Read-only, nothing to press; else Add sends the words, the priority and the kind.
  assert.equal(render({}, items).all('add-item').length, 0)
  const sent = []
  const adds = render({}, items, async (...a) => (sent.push(a), false)).all('add-item')
  assert.equal(adds.length, 4)
  adds[0].onclick()
  adds[3].onclick()
  assert.deepEqual(sent, [['add', undefined, 'Login loops', undefined, ['P0', 'kind=bug'], true], ['add', undefined, 'Someday', undefined, [], true]])

  // One on the board leaves the list for a line that counts them, and says how
  // many are done. Nothing in it to press.
  const some = [{ ...items[0], task: 'T-042' }, ...items.slice(1)]
  const taken = body => body.all('todo-taken').map(l => l.text)
  const one = render({}, some, async () => true)
  assert.deepEqual(one.all('t').map(t => t.text), ['Export', 'Runner', 'Someday'])
  assert.deepEqual(taken(one), ['1 on the board'])
  assert.deepEqual(taken(render({}, [some[0], { ...items[1], task: 'T-043', taskDone: true }])), ['2 on the board · 1 done'])
  // Added a moment ago: it keeps its place, with Undo where Add was.
  const now = render({}, some, async () => true, {}, ['T-042'])
  assert.deepEqual(now.all('t').map(t => t.text), ['Login loops', 'Export', 'Runner', 'Someday'])
  assert.deepEqual([now.all('undo').length, now.all('add-item').length, now.all('todo-taken').length], [1, 3, 0])
  // All of them there: only the line.
  const none = render({}, items.map(i => ({ ...i, task: 'T-001' })), async () => true)
  assert.deepEqual([none.all('todo-row').length, none.all('todo-seg').length, none.all('todo-taken').length], [0, 0, 1])
})

test('a card is as wide as you made it, down to a phone, where only the small ones are half', () => {
  const src = PAGE.slice(PAGE.indexOf('function fitSpans() {'), PAGE.indexOf('// Each card across as many'))
  const spans = (narrow, phone, cols = 2) => {
    const children = [[false, 1, 1], [false, 1], [false, 2, 2], [true, 1], [true, 2, 2]].map(([square, span, saved]) => ({
      style: {},
      dataset: { span: String(span), saved: saved ? String(saved) : '' },
      classList: { contains: c => c === 'square' && square, toggle(c, on) { this[c] = on } },
    }))
    new Function('document', 'columnCount', 'narrow', 'phone', 'packCards', `${src}\nfitSpans()`)({ getElementById: () => ({ children, querySelector: () => null }), querySelector: () => null }, () => cols, { matches: narrow }, { matches: phone }, () => {})
    // Its title is smaller beside another card, not when it has the row.
    for (const c of children) assert.equal(c.classList.beside, cols > 1 && c.dataset.shown === '1')
    return children.map(c => c.dataset.shown + c.dataset.saved)
  }
  // Half by you, never sized, full by you, then two small ones. Shown, then saved.
  assert.deepEqual(spans(false, false), ['11', '1', '22', '1', '22'], 'wide')
  assert.deepEqual(spans(true, false), ['11', '2', '22', '1', '22'], 'a side panel')
  assert.deepEqual(spans(true, true), ['21', '2', '22', '1', '22'], 'a phone')
  assert.deepEqual(spans(true, true, 1), ['11', '1', '12', '1', '12'], 'one column')
})

test('a redraw keeps the page where it is scrolled, with room when it got shorter', () => {
  const src = PAGE.slice(PAGE.indexOf('let naturalPage = null'), PAGE.indexOf('function draw(blocks) {'))
  const cards = 900
  const root = { style: { minHeight: '' }, get offsetHeight() { return Math.max(cards, parseInt(this.style.minHeight) || 0) } }
  const document = { getElementById: () => root, documentElement: { get scrollHeight() { return Math.max(800, root.offsetHeight + 100) } } }
  let onScroll
  const window = { addEventListener: (_, f) => (onScroll = f) }
  const at = { y: 0 }
  const make = new Function('document', 'window', 'at', 'innerHeight', 'scrollX', 'scrollTo', `with (at) { ${src.replaceAll('scrollY', 'at.y')}; return keepPlace }`)
  const keepPlace = make(document, window, at, 800, 0, (_, y) => (at.y = y))
  // The page still reaches where you are: back there, and nothing added.
  keepPlace(150)
  assert.deepEqual([at.y, root.style.minHeight], [150, ''])
  // It got shorter: just enough room to stay.
  at.y = 0
  keepPlace(600)
  assert.deepEqual([at.y, root.style.minHeight], [600, '1300px'])
  // Scrolling up gives the room back, then all of it.
  at.y = 300
  onScroll()
  assert.equal(root.style.minHeight, '1000px')
  at.y = 100
  onScroll()
  assert.equal(root.style.minHeight, '')
  // Every redraw ends with it.
  assert.match(PAGE, /const place = scrollY\n[\s\S]*? {2}keepPlace\(place\)\n\}\n/)
})

test("a pull on a card's edge: the outline goes with the hand, then snaps to whole columns", () => {
  const src = PAGE.slice(PAGE.indexOf('function pulled('), PAGE.indexOf('const cardSizes = '))
  const pulled = new Function(`${src.slice(0, src.indexOf('\n}\n') + 3)}; return pulled`)()
  const half = { start: 1, max: 2, colW: 254, gap: 18 }
  assert.deepEqual(pulled(half, 0), { span: 1, width: 254 })
  assert.deepEqual(pulled(half, 40), { span: 1, width: 294 })
  assert.deepEqual(pulled(half, 100), { span: 2, width: 526 })
  // No further than the board, no narrower than a column.
  assert.deepEqual(pulled(half, 900), { span: 2, width: 526 })
  assert.deepEqual(pulled(half, -900), { span: 1, width: 254 })
  const full = { start: 3, max: 3, colW: 300, gap: 18 }
  assert.deepEqual(pulled(full, -50), { span: 3, width: 886 })
  assert.deepEqual(pulled(full, -120), { span: 2, width: 618 })
  assert.deepEqual(pulled(full, -900), { span: 1, width: 300 })
})

test('Edit saves each tap on a block in turn, keeps its place, and goes back if a save fails', async () => {
  const src = PAGE.slice(PAGE.indexOf('// Taps on blocks, saved'), PAGE.indexOf('function blocksTab()'))
  const calls = []
  const busy = []
  const arrange = (ids, quiet) => new Promise(done => calls.push({ ids: ids.join(), quiet, done }))
  const blockTaps = new Function('arrange', 'setBusy', `${src}; return blockTaps`)(arrange, on => busy.push(on))
  const rows = ['clock', 'tasks', 'todo', 'ci'].map(id => ({ id, enabled: id !== 'ci' }))
  const on = () => rows.filter(b => b.enabled).map(b => b.id).join()
  const settle = () => new Promise(r => setImmediate(r))
  const [clock, , todo, ci] = rows
  const tap = blockTaps(rows, () => {})
  // Shown at once; the taps made while it saves go together, as they end up.
  const first = tap(clock)
  assert.equal(on(), 'tasks,todo')
  tap(ci)
  tap(clock)
  assert.equal(calls.length, 1)
  calls[0].done(true)
  await settle()
  // Back above Tasks, where it was; and no pop-up for a tap.
  assert.deepEqual(calls.map(c => c.ids), ['tasks,todo', 'clock,tasks,todo,ci'])
  assert.ok(calls.every(c => c.quiet))
  calls[1].done(true)
  await first
  assert.deepEqual(busy, [true, false])
  const failing = tap(todo)
  assert.equal(on(), 'clock,tasks,ci')
  calls[2].done(false)
  await failing
  assert.equal(on(), 'clock,tasks,todo,ci')
})

test('in a chat the board starts with Tasks alone; with no Tasks it is whole', () => {
  const src = PAGE.match(/const shownOf = .*/)[0]
  const shownOf = new Function(`${src}; return shownOf`)()
  const blocks = [{ type: 'line', id: 'ci' }, { type: 'tasks', id: 'tasks' }, { type: 'clock', id: 'clock' }]
  assert.deepEqual(shownOf(blocks, false).map(b => b.id), ['tasks'])
  assert.equal(shownOf(blocks, true), blocks)
  assert.deepEqual(shownOf([blocks[0]], false), [blocks[0]])
  // Edit changes what is on the whole board, so it opens that.
  assert.match(PAGE.slice(PAGE.indexOf('function openEdit()')), /^[\s\S]{0,700}showWhole\(true\)/)
  // Only a chat starts short: not the browser's page, nor a side panel's.
  assert.match(PAGE, /let whole = true\n/)
  assert.equal(PAGE.match(/whole = false/g).length, 1)
  assert.ok(PAGE.indexOf('whole = false') > PAGE.indexOf('const waiting = new Map()'))
})

test('light or dark: your pick, else the app\'s, else the system\'s', () => {
  const themeOf = new Function(`${PAGE.match(/const themeOf = .*/)[0]}; return themeOf`)()
  assert.equal(themeOf('dark', 'light', false), 'dark')
  assert.equal(themeOf(null, 'light', true), 'light')
  assert.equal(themeOf(null, null, true), 'dark')
  assert.equal(themeOf('', 'purple', false), 'light')
})

test('the frame in a chat is told the board\'s own height, and room for an open Edit', () => {
  const from = PAGE.indexOf('    tellSize = () => {')
  const src = PAGE.slice(from, PAGE.indexOf('    // What the app says of itself', from))
  const told = (body, sheet) => {
    let sent
    const document = { documentElement: { scrollHeight: 9999 }, body: { getBoundingClientRect: () => ({ height: body }) }, querySelector: () => (sheet ? { scrollHeight: sheet } : null) }
    new Function('document', 'post', `let tellSize; ${src}; tellSize()`)(document, m => (sent = m))
    assert.equal(sent.method, 'ui/notifications/size-changed')
    return sent.params.height
  }
  assert.equal(told(645.5), 646)
  assert.equal(told(400, 600), 696)
  assert.equal(told(900, 600), 900)
})

test('the page has one Edit button, not one for each of its tabs', () => {
  const header = PAGE.match(/<header>.*<\/header>/)[0]
  assert.deepEqual([...header.matchAll(/<button id="([^"]+)"/g)].map(m => m[1]), ['theme-btn', 'edit-btn'])
})

test('the text a model reads has Tasks first, wherever its card is', () => {
  assert.match(blocksText([SAMPLES.clock, SAMPLES.tasks]), /^Tasks: [\s\S]*\nClock: /)
})

test('on the page an urgent need is red in words too, not by its dot alone', () => {
  assert.match(PAGE, /n\.level === 'high' \? 'need urgent' : 'need'/)
  assert.match(PAGE, /\.need\.urgent \.what \{ color: [^}]*var\(--mb-bad\)/)
})

test('a task nobody holds opens to Take it and Remove, and the first starts open until one is picked', () => {
  const src = PAGE.slice(PAGE.indexOf('// The task opened by its title, one at a time'), PAGE.indexOf('// Copies, or throws.'))
  const el = (tag, cls = '', text = '') => ({
    tag, cls: cls ?? '', text, kids: [], dataset: {}, setAttribute(k, v) { this[k] = v }, append(...k) { this.kids.push(...k) },
    all(c) { return this.kids.flatMap(k => (k?.cls === undefined ? [] : [...(k.cls.split(' ').includes(c) ? [k] : []), ...k.all(c)])) },
  })
  const page = (act, picks = {}) => {
    const row = new Function('el', 'act', 'busy', 'KIND_COLOR', 'whoOf', 'actionButton', 'note', 'redrawNow', 'groupsPick', 'keepGroups', 'handoffOpen', 'handoffView', 'document', `${src}; return taskRow`)(
      el, act, false, {}, t => (t.yours ? { text: 'you · 1 m' } : t.owner ? { text: `${t.owner} · 1 m` } : {}), a => el('button', 'inrow', a.label), null, () => {}, picks, () => {}, () => true, () => el('div', 'handoff'), { querySelectorAll: () => [], querySelector: () => null })
    return (t = {}, first = false) => {
      const rows = el('div')
      const task = { id: 'T-001', title: 'Login loops', status: 'todo', ...t }
      row({ actions: task.waitingOn || (task.status === 'claimed' && !task.yours) ? [] : [{ id: 'claim', label: 'Take it', target: task.id }, ...(task.yours ? ['note', 'release', 'done'].map(id => ({ id, label: id, target: task.id })) : [])].slice(task.yours ? 1 : 0) }, task, 'ready', rows, first)
      return rows
    }
  }
  const has = rows => ['go', 'remove', 'chev', 'inrow'].map(c => rows.all(c).length)
  const sent = []
  const picks = {}
  const draw = page(async (...a) => (sent.push(a.slice(0, 2)), false), picks)
  assert.deepEqual([has(draw({}, true)), has(draw())], [[1, 1, 1, 0], [0, 0, 1, 0]], 'the first shows how; the rest have the arrow')
  // Opened: one at a time, and from then on none opens by itself.
  draw({ id: 'T-002' }).all('title')[0].onclick()
  assert.deepEqual([has(draw({}, true)), has(draw({ id: 'T-002' }))], [[0, 0, 1, 0], [1, 1, 1, 0]])
  assert.equal(draw({ id: 'T-002' }).all('title')[0]['aria-expanded'], 'true')
  draw({ id: 'T-002' }).all('title')[0].onclick()
  assert.equal(draw({ id: 'T-002' }).all('go').length, 0)
  assert.equal(page(async () => false, picks)({}, true).all('go').length, 0, 'nor after a reload')

  const open = t => page(async (...a) => (sent.push(a.slice(0, 2)), false))(t, true)
  open().all('go')[0].onclick()
  open().all('remove')[0].onclick()
  assert.deepEqual(sent, [['claim', 'T-001'], ['remove', 'T-001']])
  const stays = open({ stays: 'codex 1 worked on it' })
  assert.deepEqual([has(stays), stays.all('task-more')[0].kids.length], [[1, 0, 1, 0], 1], 'no Remove, and no word of it')
  // Nothing to take and nothing to remove: nothing to open.
  assert.deepEqual(has(open({ waitingOn: ['T-009'], stays: 'codex 1 worked on it' })), [0, 0, 0, 0])
  // One that waits can't be taken yet; one with a handoff has it, then only the taking.
  assert.deepEqual(has(open({ waitingOn: ['T-009'] })), [0, 1, 1, 0])
  const handed = open({ handoff: {}, stays: 'codex 1 worked on it' })
  assert.deepEqual([has(handed), handed.all('handoff').length], [[1, 0, 1, 0], 1])
  // Yours starts open: finish it or put it back, no Remove and no Note.
  sent.length = 0
  const yours = open({ status: 'claimed', yours: true })
  assert.deepEqual([has(yours), yours.all('act').map(b => b.text)], [[1, 0, 1, 0], ['done', 'release']])
  // "you" stands out in it; an agent's name doesn't.
  const [who] = yours.all('state')
  assert.deepEqual([who.kids[0].tag, who.kids[0].text, who.kids[1]], ['b', 'you', ' · 1 m'])
  const [agent] = open({ status: 'claimed', owner: 'codex 1' }).all('state')
  assert.deepEqual([agent.text, agent.kids], ['codex 1 · 1 m', []])
  yours.all('aside')[0].onclick()
  assert.deepEqual(sent, [['release', 'T-001']])
  // Held by someone, or a page that can't press anything: just its title.
  assert.deepEqual([open({ status: 'claimed' }).all('title')[0].tag, page(null)({}, true).all('title')[0].tag], ['span', 'span'])
})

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
  live: lineBlock({ id: 'live', state: 'ok', text: '1 of 2 live: claude 1, codex', agents: [{ name: 'claude 1', lastSeen: '2026-11-28T00:00:00Z', you: true }, { name: 'codex', lastSeen: '2026-11-27T00:00:00Z', you: false }] }, { title: 'Live', type: 'live' }),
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
  const src = PAGE.slice(PAGE.indexOf('function cardFoot'), PAGE.indexOf('// The priority control.'))
  const el = (tag, cls = '', text = '') => ({
    tag, cls, text, kids: [], attrs: {}, dataset: {}, classList: { add() {} },
    append(...k) { this.kids.push(...k) },
    setAttribute(k, v) { this.attrs[k] = v },
    get words() { return [this.text, ...this.kids.map(k => k.words)].filter(Boolean).join(' ') },
    all(c) { return [...(this.cls.split(' ').includes(c) ? [this] : []), ...this.kids.flatMap(k => k.all(c))] },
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
  assert.equal(draw().count, '2 to fix')
  assert.equal(row(0).words, 'Claude can run 2 risky commands without asking find and nohup Fix:  type /permissions in Claude Code')
  assert.equal(row(0).all('sdot')[0].attrs['aria-label'], 'fix soon')
  // One that can wait has a hollow dot; with no facts, there is nothing to press.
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
  assert.equal(draw().all('card-foot')[0].words, 'allowctl')
  assert.equal(draw().all('card-foot')[0].title, 'Not checked: Cursor, Windsurf')
  // Nothing to fix says so.
  const calm = draw({ problems: [] })
  assert.equal(calm.count, '')
  assert.equal(calm.words, '✓ Nothing to fix allowctl')
  assert.match(page.draw({ problems: [], agents: [], unchecked: [] }).words, /^No agents here that allowctl can check/)
})

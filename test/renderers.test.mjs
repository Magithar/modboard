// Every renderer draws every view (plan 2.7): the widget and the bench page
// (lib/web/board.html), and the text a model or a terminal gets
// (lib/mcp.mjs blocksText). And the widget and the bench are handed exactly
// the same blocks.

import fs from 'node:fs'
import http from 'node:http'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { VIEW_TYPES, checkBlock, lineBlock, tasksBlock } from '../lib/block-data.mjs'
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
function accessCard() {
  const src = PAGE.slice(PAGE.indexOf('function cardFoot'), PAGE.indexOf('// The priority control.'))
  const el = (tag, cls = '', text = '') => ({
    tag, cls, text, kids: [], attrs: {}, dataset: {},
    append(...k) { this.kids.push(...k) },
    setAttribute(k, v) { this.attrs[k] = v },
    get firstElementChild() { return this.kids[0] },
    get lastElementChild() { return this.kids.at(-1) },
    get words() { return [this.text, ...this.kids.map(k => k.words)].filter(Boolean).join(' ') },
    all(c) { return [...(this.cls.split(' ').includes(c) ? [this] : []), ...this.kids.flatMap(k => k.all(c))] },
  })
  const saved = {}
  const page = new Function('el', 'stored', 'store', 'redrawNow', 'document', `${src}; return { accessOf, accessDot, accessSays, drawAccess }`)(
    el, () => ({}), (k, v) => (saved[k] = { ...v }), () => {}, { querySelector: () => null },
  )
  const draw = text => {
    const body = Object.assign(el('section'), { querySelector: () => null })
    page.drawAccess(page.accessOf(text), body)
    return body
  }
  return { ...page, draw, saved }
}

test("the page reads allowctl's line as agents, and leaves any other text alone", () => {
  const { accessOf, accessDot, accessSays } = accessCard()
  assert.deepEqual(accessOf('Claude: some shell, web · OpenCode: web · Codex: 4 MCP · 5 unchecked'), {
    agents: [
      { name: 'Claude', can: ['some shell', 'web'], servers: [] },
      { name: 'OpenCode', can: ['web'], servers: [] },
      { name: 'Codex', can: ['4 MCP'], servers: [] },
    ],
    none: null,
    unchecked: 5,
  })
  // Only the web and connected servers are grey; a word it doesn't know is not.
  const colors = { bad: ['web', 'no sandbox'], warn: ['some shell', 'web'], low: ['web', '4 MCP'] }
  for (const [color, can] of Object.entries(colors)) assert.equal(accessDot(can), color)
  for (const can of ['edits', 'agents', 'other', 'secrets', 'new word']) assert.equal(accessDot([can]), 'warn', can)
  assert.deepEqual(['some shell', 'web', '4 MCP', '1 MCP', 'new word'].map(accessSays), ['runs some commands', 'uses the web', '4 MCP servers', '1 MCP server', 'new word'])
  for (const other of ['', 'main', '142 passed · 3 min ago', 'Claude: web · 3 passed', 'nothing pre-approved · Claude: web', 'Build: ok']) assert.equal(accessOf(other), null, other)
})

test('an agent on the Access card opens to all it may do, and closes again', () => {
  const card = accessCard()
  const line = 'Claude: some shell, web, 2 MCP · Codex: 4 MCP · 1 unchecked'
  const claude = () => card.draw(line).all('agent')[0]
  assert.equal(claude().words, 'Claude runs some commands +2')
  assert.equal(claude().tag, 'button')
  assert.equal(claude().attrs['aria-expanded'], 'false')
  assert.equal(claude().attrs['aria-label'], 'Claude, worth a look: runs some commands, 2 more')
  claude().onclick()
  assert.deepEqual(card.saved['modboard.access'], { Claude: true })
  assert.equal(claude().words, 'Claude runs some commands')
  assert.equal(card.draw(line).all('agent-more')[0].words, 'uses the web 2 MCP servers')
  assert.equal(claude().attrs['aria-expanded'], 'true')
  claude().onclick()
  assert.equal(claude().words, 'Claude runs some commands +2')
  // One thing: a dot, nothing to press.
  const codex = card.draw(line).all('agent')[1]
  assert.equal(codex.tag, 'div')
  assert.equal(codex.all('sdot').length, 1)
  // Its servers named: under other things, a dropdown of their own.
  const named = () => card.draw('Claude: web, 2 MCP (docs, github) · Codex: 1 MCP (unity)')
  const under = () => named().all('agent-more').map(m => m.words)
  assert.deepEqual(under(), [])
  named().all('agent')[0].onclick()
  assert.deepEqual(under(), ['2 MCP servers'])
  const servers = () => named().all('agent-more')[0].kids.find(k => k.tag === 'button')
  assert.equal(servers().attrs['aria-expanded'], 'false')
  servers().onclick()
  assert.equal(servers().attrs['aria-expanded'], 'true')
  assert.deepEqual(under(), ['2 MCP servers docs github'])
  // Alone, the row opens straight to them.
  named().all('agent')[1].onclick()
  assert.deepEqual(under(), ['2 MCP servers docs github', 'unity'])
  assert.equal(card.draw('nothing pre-approved · 1 unchecked').words, 'Nothing is allowed without asking you 1 other agent not checked allowctl')
  assert.equal(card.draw('Codex: 4 MCP').all('source')[0].words, 'allowctl')
})

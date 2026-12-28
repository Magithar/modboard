// board mcp: the board as an MCP server and MCP App. Read-only, and nothing
// a host or widget sends can choose what runs.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { lineBlock, tasksBlock } from '../lib/block-data.mjs'
import { UI_MIME, UI_URI, agentOf, uiUri, blocksText, createMcp, runStdio } from '../lib/mcp.mjs'

const BLOCKS = [
  tasksBlock([{ id: 'T-001', title: 'Fix login', status: 'claimed', claim: { owner: 'codex 1', since: 'x' }, notes: [] }]),
  lineBlock({ id: 'branch', state: 'ok', text: 'main' }, { title: 'Branch' }),
  lineBlock({ id: 'ci', state: 'missing', text: 'gh is not installed' }, { title: 'CI' }),
]
const mcp = (read = async () => BLOCKS) => createMcp({ read, version: '0.0.0', html: () => '<!doctype html><p>board</p>' })
const call = (handle, method, params, id = 1) => handle({ jsonrpc: '2.0', id, method, params })

test('initialize names the server and offers tools, resources and the UI extension', async () => {
  const { result } = await call(mcp(), 'initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  assert.equal(result.protocolVersion, '2025-06-18')
  assert.equal(result.serverInfo.name, 'modboard')
  assert.ok(result.capabilities.tools && result.capabilities.resources)
  assert.ok(result.capabilities.extensions['io.modelcontextprotocol/ui'])
})

test('an unknown protocol version gets one the server speaks', async () => {
  const { result } = await call(mcp(), 'initialize', { protocolVersion: '1999-01-01' })
  assert.equal(result.protocolVersion, '2025-06-18')
})

test('one read-only tool, linked to the board UI, visible to model and app', async () => {
  const { result } = await call(mcp(), 'tools/list')
  assert.deepEqual(result.tools.map(t => t.name), ['board_view'])
  const [tool] = result.tools
  assert.equal(tool._meta.ui.resourceUri, uiUri())
  assert.deepEqual(tool._meta.ui.visibility, ['model', 'app'])
  assert.equal(tool.annotations.readOnlyHint, true)
})

test('board_view returns text for the model and the blocks for the widget', async () => {
  const { result } = await call(mcp(), 'tools/call', { name: 'board_view', arguments: {} })
  assert.deepEqual(result.structuredContent.blocks, BLOCKS)
  assert.equal(result.content[0].text, 'Tasks: 1 in progress · 0 waiting · 0 done\n  ● T-001  Fix login  (codex 1)\nBranch: main\nCI: gh is not installed')
})

test('board_view refuses any argument, so nothing can be smuggled in', async () => {
  const { error } = await call(mcp(), 'tools/call', { name: 'board_view', arguments: { cmd: 'rm -rf ~' } })
  assert.equal(error.code, -32602)
})

test('there is no other tool to call', async () => {
  const { error } = await call(mcp(), 'tools/call', { name: 'board_run', arguments: {} })
  assert.equal(error.code, -32602)
})

test('a board that fails to read is a tool error, not a crash', async () => {
  const { result } = await call(mcp(async () => { throw new Error('store unreadable') }), 'tools/call', { name: 'board_view' })
  assert.equal(result.isError, true)
  assert.match(result.content[0].text, /store unreadable/)
})

test('the UI resource is served as an MCP App, and no other resource is', async () => {
  const { result } = await call(mcp(), 'resources/read', { uri: UI_URI })
  assert.equal(result.contents[0].mimeType, UI_MIME)
  assert.match(result.contents[0].text, /^<!doctype html>/)
  assert.equal((await call(mcp(), 'resources/read', { uri: 'file:///etc/passwd' })).error.code, -32602)
})

// Apps keep a widget's page by its address: a new page gets a new one, so an
// app fetches it again instead of drawing the old one.
test("the page's address carries a fingerprint of the page, and changes with it", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-page-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'board.html')
  fs.writeFileSync(file, '<!doctype html><p>one')
  const one = uiUri(file)
  assert.match(one, /^ui:\/\/modboard\/board-[0-9a-f]{12}\.html$/)
  assert.equal(uiUri(file), one, 'the same page, the same address')
  fs.writeFileSync(file, '<!doctype html><p>two, longer')
  assert.notEqual(uiUri(file), one, 'a new page, a new address')
  // Every address the page has had still reads the page now; nothing else does.
  for (const uri of [UI_URI, uiUri(), 'ui://modboard/board-0123456789ab.html'])
    assert.match((await call(mcp(), 'resources/read', { uri })).result.contents[0].text, /^<!doctype html>/, uri)
  assert.equal((await call(mcp(), 'resources/read', { uri: 'ui://modboard/board-x.html' })).error.code, -32602)
  assert.equal((await call(mcp(), 'resources/list')).result.resources[0].uri, uiUri())
})

test('notifications get no answer; unknown methods and bad messages get errors', async () => {
  const handle = mcp()
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null)
  assert.equal((await call(handle, 'sampling/createMessage')).error.code, -32601)
  assert.equal((await handle({ id: 9, method: 'ping' })).error.code, -32600)
})

test('the real page reads as an MCP App', async () => {
  const { result } = await call(createMcp({ read: async () => [], version: '0' }), 'resources/read', { uri: UI_URI })
  assert.match(result.contents[0].text, /ui\/initialize/)
})

test('stdio: one message per line, and every answer is written before it exits', async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  let out = ''
  output.on('data', c => (out += c))
  const slow = createMcp({ read: () => new Promise(r => setTimeout(() => r(BLOCKS), 50)), version: '0' })
  const done = runStdio(slow, { input, output })
  input.write('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"board_view"}}\n')
  input.write('not json\n')
  input.end()
  await done
  const replies = out.trim().split('\n').map(l => JSON.parse(l))
  assert.equal(replies.find(r => r.id === null).error.code, -32700)
  assert.equal(replies.find(r => r.id === 1).result.structuredContent.blocks.length, 3)
})

test('blocksText draws an unknown block type as its data', () => {
  assert.equal(blocksText([{ type: 'chart', title: 'Chart', status: 'ready', data: { n: 3 } }]), 'Chart: {"n":3}')
})

test('stdio: a host that hangs up mid-reply ends the session, not the process', async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  output.write = () => {
    queueMicrotask(() => output.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })))
    return false
  }
  const done = runStdio(mcp(), { input, output })
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n')
  await done
})

// The app that connects says its name; the board reads which agent it is, so
// Limits can show that agent's own.
test('the agent is read from the name the app connects with, and handed to read', async () => {
  assert.equal(agentOf('codex-mcp-client'), 'Codex')
  assert.equal(agentOf('claude-ai'), 'Claude')
  assert.equal(agentOf('claude-code'), 'Claude')
  assert.equal(agentOf('modboard-sidecar'), 'Antigravity')
  assert.equal(agentOf('some-other-app'), null)
  assert.equal(agentOf(undefined), null)
  const asked = []
  const handle = mcp(async opts => (asked.push(opts?.agent), BLOCKS))
  await call(handle, 'tools/call', { name: 'board_view', arguments: {} })
  await call(handle, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '1' } })
  await call(handle, 'tools/call', { name: 'board_view', arguments: {} }, 2)
  assert.deepEqual(asked, [null, 'Codex'])
})

test("board_view says the page's version, so a side panel kept open reloads to a new page", async () => {
  const { result } = await call(mcp(), 'tools/call', { name: 'board_view', arguments: {} })
  assert.match(result._meta.page, /^\d+(\.\d+)?$/)
})

// The Clock block's Set place: board_weather, for the widget only, like the
// task buttons. A place the board can't find comes back as its reason.
test('board_weather sets the weather place, for a widget only, and refuses with the reason', async () => {
  const asked = []
  const place = async ({ place: text, here, name }) => {
    if (here) text = 'here'
    asked.push(text)
    if (text === 'Nowhere') throw Object.assign(new Error('no place called "Nowhere"'), { code: 4 })
    if (text === 'Springfield') return { choices: [{ name: 'Springfield, Ohio' }, { name: 'Springfield, Illinois' }] }
    return `weather for ${name ?? text}`
  }
  const plain = createMcp({ read: async () => BLOCKS, place, version: '0' })
  await call(plain, 'initialize', { capabilities: {} })
  assert.equal((await call(plain, 'tools/list')).result.tools.some(t => t.name === 'board_weather'), false, 'not for a host without widgets')
  assert.equal((await call(plain, 'tools/call', { name: 'board_weather', arguments: { place: 'Berlin' } })).error.code, -32602)

  const widget = createMcp({ read: async () => BLOCKS, place, version: '0' })
  await call(widget, 'initialize', { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [UI_MIME] } } } })
  const tool = (await call(widget, 'tools/list')).result.tools.find(t => t.name === 'board_weather')
  assert.deepEqual(tool._meta.ui.visibility, ['app'])
  const ok = (await call(widget, 'tools/call', { name: 'board_weather', arguments: { place: 'Berlin' } })).result
  assert.equal(ok.content[0].text, 'weather for Berlin')
  assert.ok(ok.structuredContent.blocks.length, 'with the board as it now is')
  const no = (await call(widget, 'tools/call', { name: 'board_weather', arguments: { place: 'Nowhere' } })).result
  assert.equal(no.isError, true)
  assert.equal(no.content[0].text, 'no place called "Nowhere"')
  assert.equal((await call(widget, 'tools/call', { name: 'board_weather', arguments: { place: 'x', extra: 1 } })).error.code, -32602)
  // Or here: where this machine is, with no typing. One or the other.
  assert.equal((await call(widget, 'tools/call', { name: 'board_weather', arguments: { here: true } })).result.content[0].text, 'weather for here')
  assert.equal((await call(widget, 'tools/call', { name: 'board_weather', arguments: {} })).error.code, -32602)
  assert.equal((await call(widget, 'tools/call', { name: 'board_weather', arguments: { place: 'x', here: true } })).error.code, -32602)
  assert.deepEqual(asked, ['Berlin', 'Nowhere', 'here'])
  // More than one place is called that: the page gets them, and sends one back.
  const which = (await call(widget, 'tools/call', { name: 'board_weather', arguments: { place: 'Springfield' } })).result
  assert.deepEqual([which.isError, which.content[0].text, which.structuredContent.choices.length], [undefined, 'which one?', 2])
  assert.equal((await call(widget, 'tools/call', { name: 'board_weather', arguments: { place: '39.8,-89.6', name: 'Springfield, Illinois' } })).result.content[0].text, 'weather for Springfield, Illinois')
  assert.equal((await call(widget, 'tools/call', { name: 'board_weather', arguments: { here: true, name: 'x' } })).error.code, -32602)
})

// Alarms: board_alarm for agents (not Claude Code, whose mod has its own), and
// board_alarms for the widget's Clock block only.
test('board_alarm rings the person for an agent; board_alarms is the widget\'s', async () => {
  const did = []
  const alarms = {
    once: args => (did.push(['once', args]), args.at ? { at: args.at, note: args.note } : { now: true, at: '10:00', note: args.note }),
    set: t => (did.push(['set', t]), { set: t }),
    clear: t => (did.push(['clear', t]), { off: t === undefined ? 'all' : [t] }),
    take: () => (did.push(['take']), { due: [{ at: '10:00', note: 'x', due: 1 }], missed: [] }),
    active: id => (did.push(['active', id]), { active: id }),
    ring: (at, by) => (did.push(['ring', at, by]), { key: `2026-12-04 ${at}`, stopped: false, sound: by === 'w1' }),
    stop: key => (did.push(['stop', key]), { key, stopped: true }),
  }
  const codex = createMcp({ read: async () => BLOCKS, alarms, version: '0' })
  await call(codex, 'initialize', { clientInfo: { name: 'codex-mcp-client' }, capabilities: {} })
  const names = (await call(codex, 'tools/list')).result.tools.map(t => t.name)
  assert.ok(names.includes('board_alarm'))
  assert.equal(names.includes('board_alarms'), false, 'the widget tool only for a host with widgets')
  assert.equal((await call(codex, 'tools/call', { name: 'board_alarm', arguments: { note: 'shipped' } })).result.content[0].text, 'the board rings now: shipped')
  assert.equal((await call(codex, 'tools/call', { name: 'board_alarm', arguments: { note: 'x', at: '18:00', inMinutes: 5 } })).error.code, -32602)

  const cc = createMcp({ read: async () => BLOCKS, alarms, version: '0' })
  await call(cc, 'initialize', { clientInfo: { name: 'claude-code' }, capabilities: {} })
  assert.equal((await call(cc, 'tools/list')).result.tools.some(t => t.name === 'board_alarm'), false, 'Claude Code has the mod\'s')

  const widget = createMcp({ read: async () => BLOCKS, alarms, version: '0' })
  await call(widget, 'initialize', { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [UI_MIME] } } } })
  const tool = (await call(widget, 'tools/list')).result.tools.find(t => t.name === 'board_alarms')
  assert.deepEqual(tool._meta.ui.visibility, ['app'])
  const set = (await call(widget, 'tools/call', { name: 'board_alarms', arguments: { set: '07:30' } })).result
  assert.equal(set.content[0].text, 'alarm set for 07:30, every day')
  assert.ok(set.structuredContent.blocks.length)
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { off: 'all' } })).result.content[0].text, 'alarms off')
  assert.deepEqual((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { take: true } })).result.structuredContent.taken.due[0].note, 'x')
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { set: '1', take: true } })).error.code, -32602)
  // The widget sounds a ring only where the person is; a stop is for every display.
  await call(widget, 'tools/call', { name: 'board_alarms', arguments: { active: 'w1' } })
  assert.deepEqual((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { ring: '06:00', by: 'w1' } })).result.structuredContent.claim, { key: '2026-12-04 06:00', stopped: false, sound: true })
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { ring: '06:00' } })).error.code, -32602)
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { stop: '2026-12-04 06:00' } })).result.structuredContent.stop.stopped, true)
  assert.deepEqual(did.map(d => d[0]), ['once', 'set', 'clear', 'take', 'active', 'ring', 'stop'])
})

// The timer: board_timer for agents (not Claude Code, whose mod has its own),
// and the widget's Timer block through board_alarms: start, stop, and whether
// it is the one to ring a timer that ran out.
test('board_timer starts and stops the timer for an agent; the widget starts, stops and takes its ring', async () => {
  const did = []
  let rung = false
  const alarms = {
    timer: args => (did.push(['timer', args]), { timer: { endsAt: 1, min: args.minutes, ...(args.note ? { note: args.note } : {}) } }),
    timerOff: () => (did.push(['off']), { timer: null, stopped: true }),
    timerTake: endsAt => (did.push(['take', endsAt]), { ring: endsAt === 1 && !rung && (rung = true) }),
  }
  const codex = createMcp({ read: async () => BLOCKS, alarms, version: '0' })
  await call(codex, 'initialize', { clientInfo: { name: 'codex-mcp-client' }, capabilities: {} })
  assert.ok((await call(codex, 'tools/list')).result.tools.some(t => t.name === 'board_timer'))
  assert.equal((await call(codex, 'tools/call', { name: 'board_timer', arguments: { minutes: 40, note: 'the build' } })).result.content[0].text, 'the timer runs 40 min, on every board: the build')
  assert.equal((await call(codex, 'tools/call', { name: 'board_timer', arguments: { off: true } })).result.content[0].text, 'the timer is stopped')
  for (const bad of [{}, { minutes: 5, off: true }, { minutes: 5, at: '6pm' }])
    assert.equal((await call(codex, 'tools/call', { name: 'board_timer', arguments: bad })).error.code, -32602, JSON.stringify(bad))

  const cc = createMcp({ read: async () => BLOCKS, alarms, version: '0' })
  await call(cc, 'initialize', { clientInfo: { name: 'claude-code' }, capabilities: {} })
  assert.equal((await call(cc, 'tools/list')).result.tools.some(t => t.name === 'board_timer'), false, 'Claude Code has the mod\'s')
  assert.equal((await call(cc, 'tools/call', { name: 'board_timer', arguments: { minutes: 5 } })).error.code !== undefined, true)

  const widget = createMcp({ read: async () => BLOCKS, alarms, version: '0' })
  await call(widget, 'initialize', { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [UI_MIME] } } } })
  const started = (await call(widget, 'tools/call', { name: 'board_alarms', arguments: { timer: 25, note: 'tea' } })).result
  assert.equal(started.content[0].text, 'timer set for 25 min')
  assert.ok(started.structuredContent.blocks.length, 'answers with the board, so the widget redraws')
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { timer: 'off' } })).result.content[0].text, 'timer stopped')
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { timerTake: 1 } })).result.structuredContent.ring, true)
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { timerTake: 1 } })).result.structuredContent.ring, false, 'rung once')
  assert.equal((await call(widget, 'tools/call', { name: 'board_alarms', arguments: { set: '7:30', note: 'x' } })).error.code, -32602, 'a note only with timer')
  assert.deepEqual(did.map(d => d[0]), ['timer', 'off', 'timer', 'off', 'take', 'take'])
})

// The widget's sync: board_changes, for a host that draws the widget only;
// a change comes with the board, so the widget draws it without asking again.
test('board_changes waits for a change for the widget, and brings the board with one', async () => {
  const answers = [{ changed: [], stamp: { board: 'a' } }, { changed: ['board'], stamp: { board: 'b' } }]
  const asked = []
  const changes = async since => (asked.push(since), answers.shift())
  const codex = createMcp({ read: async () => BLOCKS, changes, version: '0' })
  await call(codex, 'initialize', { clientInfo: { name: 'codex-mcp-client' }, capabilities: {} })
  assert.equal((await call(codex, 'tools/list')).result.tools.some(t => t.name === 'board_changes'), false, 'not for an agent')

  const widget = createMcp({ read: async () => BLOCKS, changes, version: '0' })
  await call(widget, 'initialize', { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [UI_MIME] } } } })
  const tool = (await call(widget, 'tools/list')).result.tools.find(t => t.name === 'board_changes')
  assert.deepEqual(tool._meta.ui.visibility, ['app'])
  const quiet = (await call(widget, 'tools/call', { name: 'board_changes', arguments: {} })).result
  assert.deepEqual(quiet.structuredContent, { changed: [], stamp: { board: 'a' } })
  const moved = (await call(widget, 'tools/call', { name: 'board_changes', arguments: { since: { board: 'a' } } })).result
  assert.deepEqual(moved.structuredContent.changed, ['board'])
  assert.ok(moved.structuredContent.blocks.length, 'with the board')
  assert.deepEqual(asked, [undefined, { board: 'a' }])
  assert.equal((await call(widget, 'tools/call', { name: 'board_changes', arguments: { wait: 5 } })).error.code, -32602)
})

// Antigravity's panel (lib/sidecar.mjs) is a display: it gets the widget's
// tools, never an agent's, though its bridge passes any board_* call on.
test("Antigravity's panel gets the widget's tools, never an agent's", async () => {
  const alarms = { once: () => ({ now: true, at: '10:00', note: 'x' }), timer: () => ({ timer: { endsAt: 1, min: 5 } }), timerOff: () => ({ stopped: true }) }
  const panel = createMcp({ read: async () => BLOCKS, alarms, changes: async () => ({ changed: [], stamp: {} }), version: '0' })
  await call(panel, 'initialize', { clientInfo: { name: 'modboard-sidecar' }, capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [UI_MIME] } } } })
  const names = (await call(panel, 'tools/list')).result.tools.map(t => t.name)
  assert.ok(names.includes('board_changes') && names.includes('board_alarms'), 'the widget\'s')
  assert.equal(names.includes('board_alarm') || names.includes('board_timer'), false, 'no agent\'s')
  assert.equal((await call(panel, 'tools/call', { name: 'board_alarm', arguments: { note: 'x' } })).error.code, -32602)
})

test("a system error's code never becomes the JSON-RPC error code: those are integers", async () => {
  const handle = createMcp({ read: async () => [], version: '0', html: () => fs.readFileSync('/nonexistent/board.html', 'utf8') })
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: UI_URI } })
  assert.equal(r.error.code, -32603)
  assert.match(r.error.message, /ENOENT/)
})

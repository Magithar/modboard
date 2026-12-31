// What a display's buttons may do: claim, note, release or finish one task
// for the person, by name, or add one. The board's own rules decide; a request can't stretch them.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createEngine } from '../lib/engine.mjs'
import { boardActions } from '../lib/board-actions.mjs'
import { onBoard, tasksBlock } from '../lib/block-data.mjs'
import { createMcp } from '../lib/mcp.mjs'
import { memoryStore } from '../examples/store-memory.mjs'

async function setup() {
  const board = createEngine(memoryStore())
  await board.add('human', { title: 'free' }) // T-001
  await board.add('human', { title: 'held' }) // T-002
  await board.add('human', { title: 'blocked', after: ['T-001'] }) // T-003
  await board.claim('T-002', 'codex 1')
  return { board, act: boardActions(board, 'human') }
}
const refused = async (promise, re) => assert.match(await promise.then(() => 'went through', e => e.message), re)

test('a task the person takes stays theirs, past any lease, a note included; an agent’s does not', async () => {
  const board = createEngine(memoryStore(), { leaseMs: 30, holder: { hold: () => ({ pid: 1, name: 'node' }), gone: h => !!h } })
  for (const title of ['mine', 'theirs']) await board.add('human', { title })
  const act = boardActions(board, 'human')
  await act({ action: 'claim', target: 'T-001' })
  await board.claim('T-002', 'codex 1')
  await act({ action: 'note', target: 'T-001', text: 'half way' })
  await new Promise(resolve => setTimeout(resolve, 60))
  const [mine, theirs] = await board.list()
  assert.deepEqual([mine.status, mine.claim.owner, theirs.status], ['claimed', 'human', 'todo'])
  // Tied to no process, so closing where it was made doesn't end it.
  assert.equal(mine.claim.holder, undefined)
  // Nor is it "idle" to a display.
  assert.ok(Date.parse(mine.claim.expiresAt) - Date.now() > 365 * 86_400_000)
  await refused(board.claim('T-001', 'codex 1'), /^T-001 is already claimed by human$/)
  await act({ action: 'release', target: 'T-001' })
  assert.equal((await board.claim('T-001', 'codex 1')).claim.owner, 'codex 1')
})

test('claim, note and release a free task as the person', async () => {
  const { board, act } = await setup()
  assert.equal(await act({ action: 'claim', target: 'T-001' }), 'claimed T-001')
  assert.equal((await board.show('T-001')).claim.owner, 'human')
  await act({ action: 'note', target: 'T-001', text: '  looked at it  ' })
  assert.equal((await board.show('T-001')).notes.at(-1).text, 'looked at it')
  await act({ action: 'release', target: 'T-001' })
  assert.equal((await board.show('T-001')).status, 'todo')
})

test("a person's claim from a display lasts hours, not an agent's minutes", async () => {
  const { board, act } = await setup()
  await act({ action: 'claim', target: 'T-001' })
  const { claim } = await board.show('T-001')
  assert.ok(Date.parse(claim.expiresAt) - Date.now() > 3 * 60 * 60 * 1000)
})

test("another agent's task can't be claimed, noted or released", async () => {
  const { board, act } = await setup()
  for (const action of ['claim', 'release']) await refused(act({ action, target: 'T-002' }), /held by codex 1/)
  await refused(act({ action: 'note', target: 'T-002', text: 'hi' }), /held by codex 1/)
  assert.equal((await board.show('T-002')).claim.owner, 'codex 1')
})

test('a task waiting on another, or one already done, is not offered', async () => {
  const { board, act } = await setup()
  await refused(act({ action: 'claim', target: 'T-003' }), /can't claim T-003/)
  await board.claim('T-001', 'codex 2')
  await board.done('T-001', 'codex 2', 'tested')
  await refused(act({ action: 'claim', target: 'T-001' }), /can't claim T-001/)
})

test('done says how it was checked, and only for a task the person holds', async () => {
  const { board, act } = await setup()
  await refused(act({ action: 'done', target: 'T-001', text: 'ok' }), /can't finish T-001/)
  await refused(act({ action: 'done', target: 'T-002', text: 'ok' }), /held by codex 1/)
  await act({ action: 'claim', target: 'T-001' })
  await refused(act({ action: 'done', target: 'T-001' }), /needs some text/)
  assert.equal(await act({ action: 'done', target: 'T-001', text: 'opened it' }), 'finished T-001')
  const t = await board.show('T-001')
  assert.deepEqual([t.status, t.notes.at(-1).text], ['done', 'VERIFIED: opened it'])
  assert.equal(await act({ action: 'done', target: 'T-001', text: 'opened it' }), 'T-001 is already finished')
  assert.equal((await board.show('T-001')).notes.length, 1)
})

test('add makes one task, as the person, even when it is delivered twice', async () => {
  const { board, act } = await setup()
  const args = { action: 'add', text: ' Fix the\nlogin ', accept: 'it signs in' }
  assert.deepEqual(await Promise.all([act(args), act(args)]), ['added T-004', 'already added T-004'])
  const t = await board.show('T-004')
  assert.deepEqual([t.title, t.accept, t.createdBy, t.status], ['Fix the login', 'it signs in', 'human', 'todo'])
  assert.equal((await board.list({ all: true })).length, 4)
  assert.equal(await act({ ...args, accept: 'something else' }), 'added T-005')
  await refused(act({ action: 'add', text: '  ' }), /needs some text/)
  await refused(act({ action: 'add', target: 'T-001', text: 'x' }), /takes no task id/)
  await refused(act({ action: 'add', text: 'x', accept: 'x'.repeat(501) }), /at most 500/)
  await refused(act({ action: 'claim', target: 'T-001', accept: 'x' }), /takes no accept/)
})

test('only these actions, on a task id, with text only where it is taken', async () => {
  const { act } = await setup()
  await refused(act({ action: 'run', target: 'T-001' }), /no action/)
  await refused(act({ action: 'claim', target: '../../etc/passwd' }), /not a task id/)
  await refused(act({ action: 'claim', target: 'T-001; rm -rf ~' }), /not a task id/)
  await refused(act({ action: 'claim', target: 'T-001', text: 'x' }), /takes no text/)
  await refused(act({ action: 'note', target: 'T-001' }), /needs some text/)
  await refused(act({ action: 'note', target: 'T-001', text: 'x'.repeat(501) }), /at most 500/)
})

test('a note on a task the person does not hold is refused', async () => {
  const { act } = await setup()
  await refused(act({ action: 'note', target: 'T-001', text: 'hi' }), /can't note T-001/)
})

test('the board offers what the person may do, and nothing on other tasks', async () => {
  const { board, act } = await setup()
  await act({ action: 'claim', target: 'T-001' })
  const b = tasksBlock(await board.list({ all: true }), { me: 'human' })
  assert.deepEqual(b.actions.map(a => `${a.id} ${a.target}`), ['note T-001', 'release T-001', 'done T-001'])
})

// Over MCP: board_act is app-only, and a refusal comes back as the board's
// reason with the board as it is, not as a protocol error.
test('mcp: board_act is for the widget only and refuses with the reason', async () => {
  const { board, act } = await setup()
  const read = async () => [tasksBlock(await board.list({ all: true }), { me: 'human' })]
  const handle = createMcp({ read, act, version: '0' })
  await handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } } })
  const call = (name, args) => handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })

  const { result: list } = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  const tool = list.tools.find(t => t.name === 'board_act')
  assert.deepEqual(tool._meta.ui.visibility, ['app'])

  const ok = (await call('board_act', { action: 'claim', target: 'T-001' })).result
  assert.equal(ok.content[0].text, 'claimed T-001')
  assert.equal(ok.structuredContent.blocks[0].data.tasks.find(t => t.id === 'T-001').owner, 'human')

  const no = (await call('board_act', { action: 'claim', target: 'T-002' })).result
  assert.equal(no.isError, true)
  assert.match(no.content[0].text, /held by codex 1/)
  assert.ok(no.structuredContent.blocks)

  assert.equal((await call('board_act', { action: 'claim', target: 'T-001', as: 'codex 1' })).error.code, -32602)
  assert.equal((await call('board_act', [])).error.code, -32602)
})

test('mcp: without act the server is read-only and has no board_act', async () => {
  const handle = createMcp({ read: async () => [], version: '0' })
  const { result } = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.deepEqual(result.tools.map(t => t.name), ['board_view'])
  const res = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'board_act', arguments: { action: 'claim', target: 'T-001' } } })
  assert.equal(res.error.code, -32602)
  const proto = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'toString', arguments: {} } })
  assert.equal(proto.error.code, -32602)
})

// A host may deliver a call the widget gave up on, after the person asked
// again: the second copy does nothing.
test('the same claim or note twice is done once', async () => {
  const { board, act } = await setup()
  await act({ action: 'claim', target: 'T-001' })
  assert.equal(await act({ action: 'claim', target: 'T-001' }), 'T-001 is already yours')
  await act({ action: 'note', target: 'T-001', text: 'looked at it' })
  assert.equal(await act({ action: 'note', target: 'T-001', text: ' looked at it ' }), 'already noted on T-001')
  await act({ action: 'note', target: 'T-001', text: 'and fixed it' })
  assert.deepEqual((await board.show('T-001')).notes.map(n => n.text), ['looked at it', 'and fixed it'])
  await refused(act({ action: 'note', target: 'T-002', text: 'hi' }), /held by codex 1/)
})

// One table (TASK_ACTIONS) drives the buttons, the checks and the schema.
test('the buttons, the checks and the tool schema all come from one table', async () => {
  const { TASK_ACTIONS } = await import('../lib/block-data.mjs')
  const { ACTION_IDS } = await import('../lib/board-actions.mjs')
  const { board, act } = await setup()
  const handle = createMcp({ read: async () => [], act, version: '0' })
  await handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } } })
  const { result } = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  const schema = result.tools.find(t => t.name === 'board_act').inputSchema.properties.action.enum
  assert.deepEqual(schema, Object.keys(TASK_ACTIONS))
  assert.deepEqual(ACTION_IDS, Object.keys(TASK_ACTIONS))
  for (const bad of [['claim'], { toString: () => 'claim' }, 'toString', 'hasOwnProperty'])
    await refused(act({ action: bad, target: 'T-001' }), /no action/)
  assert.equal((await board.show('T-001')).status, 'todo')
})

// A host that doesn't draw MCP Apps would hand board_act to its model (seen in
// Antigravity, 2026-11-26), so the tool is offered only to one that said, on
// connecting, that it draws them; the widget is the only thing that may press.
test("board_act is offered only to a host that draws MCP Apps, and can't be called by another", async () => {
  const { drawsMcpApps } = await import('../lib/mcp.mjs')
  for (const [caps, draws] of [
    [{ extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app', 'text/html+skybridge'] } } }, true],
    [{ extensions: { 'io.modelcontextprotocol/ui': {} } }, true],
    [{ extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html+skybridge'] } } }, false],
    [{ elicitation: { form: {} } }, false],
    [{}, false],
    [undefined, false],
    [{ extensions: { 'io.modelcontextprotocol/ui': true } }, false],
  ])
    assert.equal(drawsMcpApps(caps), draws, JSON.stringify(caps))

  const { board, act } = await setup()
  const handle = createMcp({ read: async () => [], act, version: '0' })
  await handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: { elicitation: {} } } })
  const { result } = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.deepEqual(result.tools.map(t => t.name), ['board_view'])
  const res = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'board_act', arguments: { action: 'claim', target: 'T-001' } } })
  assert.equal(res.error.code, -32602)
  assert.equal((await board.show('T-001')).status, 'todo')
})

// A card's width: board_size, for the widget's edge handle only.
test('board_size is offered only to a widget host, and passes the size it is given', async () => {
  const got = []
  const make = () => createMcp({ read: async () => [], resize: (id, size) => (got.push([id, size]), { id, size }), version: '0' })
  const plain = make()
  await plain({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: {} } })
  assert.equal((await plain({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'board_size', arguments: { id: 'todo', size: 2 } } })).error.code, -32602)
  const widget = make()
  await widget({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: { extensions: { 'io.modelcontextprotocol/ui': {} } } } })
  const tools = (await widget({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools
  assert.deepEqual(tools.find(t => t.name === 'board_size')._meta.ui.visibility, ['app'])
  assert.equal((await widget({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'board_size', arguments: { id: 'todo', size: 2 } } })).result.content[0].text, 'todo is 2 wide')
  assert.equal((await widget({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'board_size', arguments: { id: 'todo', size: null } } })).result.content[0].text, 'todo is back to its usual size')
  assert.deepEqual(got, [['todo', 2], ['todo', null]])
  assert.equal((await widget({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'board_size', arguments: { id: 'todo', size: 2, run: 'x' } } })).error.code, -32602)
})

// The Blocks list: board_blocks sets which blocks show and in what order,
// only for a widget host, and only with names of blocks that exist.
test('board_blocks is offered only to a widget host, and passes the list it is given', async () => {
  const got = []
  const handle = createMcp({ read: async () => [], arrange: ids => got.push(ids), catalog: () => [{ id: 'branch', title: 'Branch', about: '', source: 'built-in', enabled: true }], version: '0' })
  const ask = (id, method, params) => handle({ jsonrpc: '2.0', id, method, params })
  await ask(0, 'initialize', { capabilities: {} })
  assert.deepEqual((await ask(1, 'tools/list')).result.tools.map(t => t.name), ['board_view'])
  assert.equal((await ask(2, 'tools/call', { name: 'board_blocks', arguments: { enabled: ['branch'] } })).error.code, -32602)

  const widget = createMcp({ read: async () => [], arrange: ids => got.push(ids), catalog: () => [{ id: 'branch', title: 'Branch', about: '', source: 'built-in', enabled: true }], version: '0' })
  await widget({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: { extensions: { 'io.modelcontextprotocol/ui': {} } } } })
  const tools = (await widget({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools
  assert.deepEqual(tools.find(t => t.name === 'board_blocks')._meta.ui.visibility, ['app'])
  const view = (await widget({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'board_view', arguments: {} } })).result
  assert.equal(view.structuredContent.catalog[0].id, 'branch')
  const r = (await widget({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'board_blocks', arguments: { enabled: ['clock', 'branch'] } } })).result
  assert.equal(r.content[0].text, 'showing 2 blocks')
  assert.deepEqual(got, [['clock', 'branch']])
  assert.equal((await widget({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'board_blocks', arguments: { enabled: [], run: 'x' } } })).error.code, -32602)
})

test('an item added from the task file brings its priority and kind, and nothing else', async () => {
  const { board, act } = await setup()
  assert.equal(await act({ action: 'add', text: 'Login  loops', labels: ['P0', 'kind=bug'] }), 'added T-004')
  const t = await board.show('T-004')
  assert.deepEqual([t.title, t.labels, t.status, t.claim], ['Login loops', ['P0', 'kind=bug'], 'todo', null])
  for (const labels of ['P0', ['urgent'], ['P0', 'kind=bug', 'P1'], ['kind=<b>'], [3]]) await refused(act({ action: 'add', text: 'x', labels }), /labels are a priority/)
  await refused(act({ action: 'claim', target: 'T-001', labels: ['P0'] }), /takes no labels/)
  assert.equal((await board.list({ all: true })).length, 4)
  // Pressed on another display too: still one task.
  assert.equal(await boardActions(board, 'human')({ action: 'add', text: 'login LOOPS', labels: [] }), 'already on the board: T-004')
})

test('undo takes back a task nobody started, and it can be added again', async () => {
  const { board, act } = await setup()
  await act({ action: 'add', text: 'oops', labels: [] })
  assert.equal(await act({ action: 'remove', target: 'T-004' }), 'removed T-004')
  await refused(board.show('T-004'), /T-004 was removed/)
  // Its ID is not given to another.
  assert.equal(await act({ action: 'add', text: 'oops', labels: [] }), 'added T-005')
  await refused(act({ action: 'remove', target: 'T-002' }), /held by codex 1/)
  await refused(act({ action: 'remove', target: 'T-001' }), /T-003 waits on T-001/)
  await refused(act({ action: 'remove', target: 'T-005', text: 'x' }), /takes no text/)
})

test('a task nobody holds says why it stays exactly when it can not be removed', async () => {
  const { board, act } = await setup() // T-001 free, T-003 waits on it; T-002 held by codex 1
  for (const title of ['given back', 'taken by mistake', 'finished', 'yours after an agent', 'you wrote on it']) await board.add('human', { title }) // T-004..8
  await board.claim('T-004', 'codex 1')
  await board.release('T-004', 'codex 1')
  await act({ action: 'claim', target: 'T-005' })
  await act({ action: 'release', target: 'T-005' })
  await board.claim('T-006', 'codex 1')
  await board.done('T-006', 'codex 1', 'ran it')
  await board.claim('T-007', 'codex 1')
  await board.release('T-007', 'codex 1')
  for (const id of ['T-007', 'T-008']) await act({ action: 'claim', target: id })
  await act({ action: 'note', target: 'T-008', text: 'half way' })
  for (const id of ['T-007', 'T-008']) await act({ action: 'release', target: id })
  const tasks = await board.list({ all: true })
  const free = tasksBlock(tasks, { me: 'human' }).data.tasks.filter(t => t.status === 'todo')
  assert.deepEqual(free.map(t => [t.id, t.stays]), [
    ['T-001', 'T-003 waits on it'],
    ['T-003', undefined],
    ['T-004', 'codex 1 worked on it'],
    ['T-005', undefined],
    ['T-007', 'codex 1 worked on it'],
    ['T-008', 'you worked on it'],
  ])
  for (const t of free) {
    const removed = await act({ action: 'remove', target: t.id }).then(() => true, () => false)
    assert.equal(removed, !t.stays, t.id)
  }
  // An agent that claimed one has started it, even its own.
  await board.add('codex 1', { title: 'its own' })
  await board.claim('T-009', 'codex 1')
  await board.release('T-009', 'codex 1')
  await refused(board.remove('T-009', 'codex 1'), /worked on/)
  // The task.md list says only which are done.
  assert.deepEqual(onBoard([{ text: 'finished' }, { text: 'given back' }], tasks), [{ text: 'finished', task: 'T-006', taskDone: true }, { text: 'given back', task: 'T-004' }])
})

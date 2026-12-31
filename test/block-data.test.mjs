// The block contract: the shape every renderer reads, and what a block may
// offer as an action.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { SCHEMA_VERSION, blockData, checkBlock, lineBlock, safeBlock, tasksBlock, onBoard } from '../lib/block-data.mjs'

const NOW = Date.parse('2026-11-25T12:00:00Z')
const task = (id, over = {}) => ({ id, title: id, description: '', status: 'todo', claim: null, notes: [], ...over })

test('a block carries the contract fields and nothing a renderer must guess', () => {
  const b = blockData({ id: 'x', type: 'line', title: 'X', data: { text: 'hi' }, now: NOW })
  assert.deepEqual(Object.keys(b).sort(), ['actions', 'data', 'id', 'schemaVersion', 'status', 'title', 'type', 'updatedAt'])
  assert.equal(b.schemaVersion, SCHEMA_VERSION)
  assert.equal(b.updatedAt, '2026-11-25T12:00:00.000Z')
})

test('a block is refused without an id, a type and a title, or with an unknown status', () => {
  assert.throws(() => blockData({ type: 'line', title: 'X' }))
  assert.throws(() => blockData({ id: 'x', type: 'line', title: 'X', status: 'fine' }))
})

test('an action keeps only its name, label, target and a text input', () => {
  const b = blockData({ id: 'x', type: 't', title: 'X', actions: [{ id: 'claim', label: 'Claim', target: 'T-1', cmd: 'rm -rf /', input: 'shell' }, { id: 'note', label: 'Note', input: 'text' }] })
  assert.deepEqual(b.actions, [{ id: 'claim', label: 'Claim', target: 'T-1' }, { id: 'note', label: 'Note', input: 'text' }])
})

test('tasks: release, note and done are offered only on what `me` holds', () => {
  const held = (owner) => task('T-1', { status: 'claimed', claim: { owner, since: 'x' } })
  assert.deepEqual(tasksBlock([held('human')], { me: 'human' }).actions.map(a => a.id), ['note', 'release', 'done'])
  assert.deepEqual(tasksBlock([held('codex 1')], { me: 'human' }).actions, [])
  assert.deepEqual(tasksBlock([held('human')]).actions, [])
})

test('tasks: open tasks listed, done counted, claim offered only where it can succeed', () => {
  const b = tasksBlock(
    [
      task('T-001'),
      task('T-002', { status: 'claimed', claim: { owner: 'codex 1', since: '2026-11-25T11:00:00Z' }, labels: ['kind=bug'] }),
      task('T-003', { waitingOn: ['T-001'] }),
      task('T-004', { status: 'done' }),
      task('T-005', { notes: [{ at: 'x', by: 'claude 1', text: 'handoff', where: { worktree: '/w' } }] }),
    ],
    { now: NOW },
  )
  assert.deepEqual(b.data.counts, { inProgress: 1, waiting: 3, done: 1 })
  assert.deepEqual(b.data.tasks.map(t => t.id), ['T-001', 'T-002', 'T-003', 'T-005'])
  assert.deepEqual(b.data.tasks[1], { id: 'T-002', title: 'T-002', status: 'claimed', kind: 'bug', owner: 'codex 1', since: '2026-11-25T11:00:00Z', expiresAt: null, waitingOn: [], handedOff: false, ring: false, labels: ['kind=bug'] })
  assert.equal(b.data.tasks[3].handedOff, true)
  assert.equal(b.data.tasks[3].handedOffBy, 'claude 1')
  assert.deepEqual(b.actions.map(a => a.target), ['T-001', 'T-005'])
})

test('tasks: until an agent has worked, the page is told so; a person taking or finishing one does not count', () => {
  const first = (tasks, me = 'human') => tasksBlock(tasks, { me }).data.noAgentYet
  const by = who => [{ at: 'a', by: who, text: 'x' }]
  assert.equal(first([]), undefined)
  assert.equal(first([task('T-1')]), true)
  assert.equal(first([task('T-1', { status: 'claimed', claim: { owner: 'human' } }), task('T-2', { status: 'done', notes: by('human') })]), true)
  assert.equal(first([task('T-1', { notes: by('sam') })], 'sam'), true)
  assert.equal(first([task('T-1', { status: 'claimed', claim: { owner: 'claude 1' } })]), undefined)
  assert.equal(first([task('T-1'), task('T-2', { status: 'done', notes: by('codex 1') })]), undefined)
  assert.equal(tasksBlock([task('T-1')], { me: 'human' }).data.me, 'human')
  assert.equal(tasksBlock([task('T-1')], { me: 'human' }).actions[0].label, 'Take it')
})

test('tasks: the words that have an agent pick up a handoff, on the first one, until an agent has', () => {
  const left = (id, ...after) => task(id, { notes: [{ at: 'a', by: 'claude 1', text: 'HANDOFF: half; the rest' }, ...after] })
  const says = tasks => tasksBlock(tasks, { me: 'human' }).data.needs.items.map(i => i.say)
  const by = who => ({ at: 'b', by: who, text: 'on it' })
  const held = who => task('T-9', { status: 'claimed', claim: { owner: who }, notes: left('T-9').notes })
  assert.deepEqual(says([left('T-1'), left('T-2')]), ['pick up T-1 from its handoff', undefined])
  // The person picking one up isn't an agent doing it.
  assert.deepEqual(says([left('T-1'), held('human')]), ['pick up T-1 from its handoff'])
  assert.deepEqual(says([left('T-1'), held('codex 1')]), [undefined])
  assert.deepEqual(says([left('T-1'), { ...left('T-2', by('codex 1')), status: 'done' }]), [undefined])
  // An archived task has lost the notes that would say.
  assert.deepEqual(says([left('T-1'), task('T-2', { status: 'done', archived: true, notes: [by('human')] })]), [undefined])
})

test('tasks: who is live, a handoff the board wrote, and done tasks that ring', () => {
  const b = tasksBlock(
    [
      task('T-001', { notes: [{ at: 'a', by: 'codex 1', text: 'started' }, { at: 'b', by: 'board', text: 'HANDOFF: codex 1 stopped responding; read the notes above' }] }),
      task('T-002', { status: 'done', ring: true, notes: [{ at: 'c', by: 'claude 1', text: 'VERIFIED: ok' }] }),
      task('T-003', { status: 'done' }),
    ],
    { now: NOW, me: 'claude 1', agents: [{ name: 'claude 1', lastSeen: '2026-11-25T12:00:00Z' }, { name: 'codex 1', lastSeen: '2026-11-25T11:00:00Z' }] },
  )
  assert.equal(b.data.tasks[0].handedOff, true)
  assert.equal(b.data.tasks[0].handedOffBy, 'codex 1')
  assert.deepEqual(b.data.rung, [{ id: 'T-002', title: 'T-002', by: 'claude 1' }])
  // Done, newest first, with who finished each, as the mod's Done group.
  assert.deepEqual(b.data.done.map(t => [t.id, t.by, t.at]), [['T-002', 'claude 1', 'c'], ['T-003', null, null]])
  assert.deepEqual(b.data.tasks[0].handoff, { points: ['codex 1 stopped responding', 'read the notes above'] })
  assert.deepEqual(b.data.agents, [
    { name: 'claude 1', lastSeen: '2026-11-25T12:00:00Z', you: true },
    { name: 'codex 1', lastSeen: '2026-11-25T11:00:00Z', you: false },
  ])
  assert.deepEqual(checkBlock(b), [])
})

test('an unfinished task carries its handoff: points, where the work is, and the last check against it', () => {
  const where = { worktree: '/w/login', branch: 'login', commit: 'a1b2c3d', dirty: true, files: ['src/login.ts'] }
  const b = tasksBlock([
    task('T-001', {
      notes: [
        { at: 'a', by: 'codex 1', text: 'CHECKED: npm test', check: { cmd: 'npm test', ran: true }, where: { ...where, dirty: false } },
        { at: 'b', by: 'codex 1', text: 'HANDOFF: parser done; left the bench; see bench/', where },
      ],
    }),
  ])
  assert.deepEqual(b.data.tasks[0].handoff, {
    points: ['parser done', 'left the bench', 'see bench/'],
    where: { branch: 'login', commit: 'a1b2c3d', dirty: true, worktree: '/w/login', files: ['src/login.ts'] },
    check: 'npm test passed at a1b2c3d, before uncommitted changes',
  })
})

test('a line block carries a list and the clock its alarms', () => {
  assert.deepEqual(lineBlock({ id: 'todo', state: 'ok', text: '1 open', items: [{ text: 'x', priority: 0, depth: 0 }] }).data.items, [{ text: 'x', priority: 0, depth: 0 }])
  assert.deepEqual(lineBlock({ id: 'clock', state: 'ok', text: '10:00', alarms: { times: ['07:30'], once: [] } }, { type: 'clock' }).data.alarms, { times: ['07:30'], once: [] })
  assert.equal('items' in lineBlock({ id: 'ci', state: 'ok', text: 'x' }).data, false)
})

test('a ready block line: ok and empty are ready, anything else is an error with its reason', () => {
  assert.equal(lineBlock({ id: 'branch', state: 'ok', text: 'main' }).status, 'ready')
  assert.equal(lineBlock({ id: 'ci', state: 'empty', text: 'no runs' }).status, 'ready')
  const bad = lineBlock({ id: 'ci', state: 'missing', text: 'gh is not installed' }, { title: 'CI' })
  assert.equal(bad.status, 'error')
  assert.equal(bad.error, 'gh is not installed')
  assert.equal(bad.title, 'CI')
})

// v1 is stable: every block a display shows keeps it, and one that doesn't
// becomes an error card that says why, so it can only break itself.
test('every block modBOARD makes keeps the v1 contract', () => {
  const t = { id: 'T-001', title: 'x', status: 'todo', notes: [], labels: ['kind=bug'] }
  for (const b of [tasksBlock([t], { me: 'human' }), lineBlock({ id: 'ci', state: 'ok', text: 'green' }), lineBlock({ id: 'ci', state: 'auth', text: 'sign in' })])
    assert.deepEqual(checkBlock(b), [], b.id)
})

test('a malformed block is named and shown as an error card, not passed on', () => {
  const good = lineBlock({ id: 'ci', state: 'ok', text: 'green' })
  const cases = [
    [null, /not an object/],
    [{ ...good, schemaVersion: 2 }, /schemaVersion is 2/],
    [{ ...good, status: 'weird' }, /status/],
    [{ ...good, status: 'error', error: undefined }, /error is not a string/],
    [{ ...good, updatedAt: 'later' }, /updatedAt/],
    [{ ...good, actions: [{ id: 'claim' }] }, /needs an id and a label/],
    [{ ...good, actions: [{ id: 'run', label: 'Run', input: 'command' }] }, /malformed/],
    [{ ...good, title: '' }, /title/],
  ]
  for (const [b, why] of cases) {
    assert.match(checkBlock(b).join('; '), why)
    const shown = safeBlock(b)
    assert.deepEqual(checkBlock(shown), [])
    assert.equal(shown.status, 'error')
    assert.match(shown.error, /malformed/)
    assert.deepEqual(shown.actions, [])
  }
  assert.equal(safeBlock(good), good)
})

test("a task file's item says which task it is on the board as, done ones too", () => {
  const tasks = [task('T-001', { title: 'Login  LOOPS', status: 'done' }), task('T-002', { title: 'Export', status: 'done' }), task('T-003', { title: 'Export' }), task('T-004', { title: 'x'.repeat(500) })]
  const items = ['Login loops', 'Export', 'Export it', 'x'.repeat(600)].map(text => ({ text, priority: null }))
  assert.deepEqual(onBoard(items, tasks).map(i => i.task), ['T-001', 'T-003', undefined, 'T-004'])
  assert.equal(items[0].task, undefined, 'the items given are not changed')
})

test('the page is sent the newest 55 done, and how many there are', () => {
  const done = Array.from({ length: 60 }, (_, i) => ({ id: `T-${i + 1}`, title: 'x', status: 'done', notes: [{ by: 'a', at: new Date(i * 60_000).toISOString(), text: 'VERIFIED: x' }] }))
  const { data } = tasksBlock(done, { agents: [] })
  assert.deepEqual([data.done.length, data.done[0].id, data.counts.done], [55, 'T-60', 60])
})

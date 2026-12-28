// What needs you, and what "All clear" may claim (lib/needs.mjs).

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { tasksBlock } from '../lib/block-data.mjs'
import { needsYou } from '../lib/needs.mjs'

const ok = text => ({ state: 'ok', text })
const access = (problems = []) => ({ state: 'ok', text: '', access: { problems, agents: [], unchecked: [] } })

test('red comes first, each with its fix; what can wait is not here', () => {
  const { items } = needsYou({
    tasks: 3,
    ci: ok('failure · CI · 8 min ago'),
    access: access([{ level: 'review', text: 'soon', detail: '', fix: 'do it' }, { level: 'high', text: 'now', detail: 'why', fix: '' }, { level: 'tidy', text: 'later' }]),
    partway: [{ id: 'T-005', title: 'Settings', by: 'claude 1' }],
  })
  assert.deepEqual(items.map(i => i.text), ['now', 'CI failed · CI · 8 min ago', 'soon', 'Settings'])
  assert.deepEqual([items[2].fix, items[3].by], ['do it', 'claude 1'])
})

test('All clear names only what was checked', () => {
  const checked = given => needsYou({ tasks: 1, ...given }).checked
  assert.deepEqual(checked({}), ['Tasks'])
  assert.deepEqual(checked({ ci: ok('success · CI · 1 min ago'), access: access() }), ['Tasks', 'CI', 'Access'])
  // Nothing here to read, or a default that lacks its tool: left out.
  assert.deepEqual(checked({ ci: { state: 'empty', text: 'no origin remote' } }), ['Tasks'])
  assert.deepEqual(checked({ ci: { state: 'missing', text: 'needs gh', quiet: true } }), ['Tasks'])
  // One you chose that can't answer: no claim at all.
  assert.deepEqual(checked({ ci: { state: 'offline', text: 'offline' } }), [])
  // An access block of your own with no card says nothing to check.
  assert.deepEqual(checked({ access: ok('fine') }), ['Tasks'])
  assert.deepEqual(needsYou({}).checked, [], 'an empty board claims nothing')
})

test("the board's tasks carry it, with who stopped partway", () => {
  const t = { id: 'T-001', title: 'Login', status: 'todo', claim: null, notes: [{ at: '', by: 'codex 1', text: 'HANDOFF: half done' }] }
  assert.deepEqual(tasksBlock([t]).data.needs.items, [{ kind: 'task', level: 'review', id: 'T-001', text: 'Login', by: 'codex 1', say: 'pick up T-001 from its handoff' }])
})

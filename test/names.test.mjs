// It's one board, by one name. People read "the board", and where its parts
// need telling apart: the line, the panel, the page. This fails when an older
// name comes back into anything a person or an agent reads.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8')

// "Widget" is also what the Claude desktop app calls one of its own tabs.
const OLD = /modBar\b|modPanel\b|\bfull ?board\b|\bwidgets?\b(?!\**\s+tab)|\bdashboard\b/i
const CAPITAL = /\bthe\s+\**Board\b/
// `band` and `pane` stay as the names of two settings, so only prose is held.
const PROSE = /\b(bands?|panes?)\b/i

const DOCS = ['README.md', 'CONTRIBUTING.md', 'docs/TUTORIAL.md', 'docs/REFERENCE.md', 'docs/HOSTS.md', 'docs/AGENT-SETUP.md', 'docs/system.txt',
  'skills/modboard/SKILL.md', 'integrations/codex/skills/modboard/SKILL.md']
const MANIFESTS = ['package.json', '.claude-plugin/plugin.json', '.claude-plugin/marketplace.json',
  'integrations/codex/.codex-plugin/plugin.json', 'integrations/antigravity/modboard/plugin.json']

const blank = text => text.replace(/[^\n]/g, ' ')
// Not read as words: a picture's file name, and the line that lists the old
// names so an agent still knows them when someone uses one.
const words = text => text.replace(/[\w./-]+\.(png|mp4|gif|mjs|tsx?)\b/g, blank).replace(/\([^()]*older names:[^()]*\)/g, blank)
const prose = text => text.replace(/^```[\s\S]*?^```/gm, blank).replace(/`[^`\n]*`/g, blank)
const found = (file, text, ...rules) => rules.flatMap(rule =>
  [...text.matchAll(new RegExp(rule, rule.flags + 'g'))].map(m => `${file}:${text.slice(0, m.index).split('\n').length}: ${m[0]}`))

const sources = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.(mjs|tsx?|html)$/.test(e.name) ? [`${dir}/${e.name}`] : [])

test('the docs and the agents\' instructions call it the board', () => {
  assert.deepEqual(DOCS.flatMap(f => [...found(f, words(read(f)), OLD, CAPITAL), ...found(f, prose(words(read(f))), PROSE)]), [])
})

test('the settings and the plugin listings call it the board', () => {
  assert.deepEqual(MANIFESTS.flatMap(f => {
    const said = []
    JSON.parse(read(f), (key, value) => { if (['title', 'description', 'displayName'].includes(key) && typeof value === 'string') said.push(value) })
    return found(f, words(said.join('\n')), OLD, CAPITAL, PROSE)
  }), [])
})

test('the product\'s own messages call it the board', () => {
  const files = ['bin', 'lib', 'hooks'].flatMap(sources)
  assert.ok(files.length > 20, 'the sources were found')
  assert.deepEqual(files.flatMap(f => {
    // Comments are for people who work on modBOARD, not people who use it.
    const code = read(f).replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, blank).replace(/(^|\s)\/\/.*$/gm, blank)
    return found(f, words(code), OLD, CAPITAL, /\b(board|modboard) (pane|band)\b/i)
  }), [])
})

test('the check itself catches an old name', () => {
  for (const said of ['Open modPanel', 'on modBar:', 'type /fullboard', 'the board widget', 'opens the Board', 'the **Board**']) assert.notDeepEqual(found('x', words(said), OLD, CAPITAL), [], said)
  for (const said of ['modBOARD', 'the board', 'in the **Widget** tab', '(older names: modPanel, modBar)']) assert.deepEqual(found('x', words(said), OLD, CAPITAL), [], said)
})

// "Show the board" is /board said in words: in Claude Code both open the
// panel, and nothing opens the page beside it unless the person asks.
test('in Claude Code, "show the board" opens the panel, as /board does', () => {
  const hooks = read('hooks/register.tsx')
  const tool = hooks.slice(hooks.indexOf("name: 'board_panel'"), hooks.indexOf("name: 'board_location'"))
  assert.match(tool, /open, show or see the board/)
  assert.match(tool, /Only when they say browser/)
  assert.match(read('lib/mcp.mjs'), /if you have board_panel \(Claude Code\), call that instead/)
  for (const f of DOCS.filter(f => f.endsWith('SKILL.md'))) assert.match(read(f), /\*\*In Claude Code\*\*[^\n]*\n\s*`board_panel`/, f)
})

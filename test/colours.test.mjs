// The board's colours: what counts as one, how they are kept, and that every
// display knows the same names and roles.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modboard-colours-'))
process.env.BOARD_SETTINGS_FILE = path.join(dir, 'settings.json')
const { LOOKS, ROLES, THEMED, colourOf, coloursFrom } = await import('../lib/colours.mjs')
const { readColours, readLook, setColours, setLook } = await import('../lib/ready-blocks.mjs')
const { createMcp } = await import('../lib/mcp.mjs')
const { createBench, listen } = await import('../lib/serve.mjs')
const { changed, stamp, watchPaths } = await import('../lib/sync.mjs')
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

test('what counts as a colour', () => {
  for (const [typed, kept] of [['#FF8800', '#ff8800'], ['#f80', '#f80'], [' Cyan ', 'cyan'], ['rgb(255, 136, 0)', 'rgb(255,136,0)'], ['violet', 'violet'], ['green', ''], ['default', '']]) assert.equal(colourOf('active', typed), kept)
  for (const bad of ['', '#ff88', 'rgb(300,0,0)', 'nope', 'success', 'constructor', 'red;}', 'url(x)', 3, null]) assert.equal(colourOf('active', bad), null)
  assert.equal(colourOf('muted', 'gray'), '')
  assert.deepEqual(coloursFrom({ active: 'nope', alarm: 'pink', other: 'red', text: 3 }), { alarm: 'pink' })
})

test('colours are kept beside the other settings, one role at a time, all or nothing', () => {
  fs.writeFileSync(process.env.BOARD_SETTINGS_FILE, JSON.stringify({ weather: { name: 'X' } }))
  const paths = watchPaths({ boardDir: dir, root: null })
  const before = stamp(paths)
  setColours({ active: 'Blue' })
  assert.deepEqual(setColours({ bug: '#FF8800' }), { active: 'blue', bug: '#ff8800' })
  // Every display hears of it.
  assert.ok(changed(before, stamp(paths)).includes('settings'))
  assert.throws(() => setColours({ alarm: 'pink', text: 'nope' }), /isn't a colour/)
  assert.throws(() => setColours({ logo: 'red' }), /no colour called "logo"/)
  assert.deepEqual(readColours(), { active: 'blue', bug: '#ff8800' })
  assert.deepEqual(setColours({ active: 'green' }), { bug: '#ff8800' })
  assert.equal(readLook().look, '')
  // A look replaces all of it; Classic is the defaults.
  setLook('mono')
  assert.equal(readLook().look, 'mono')
  assert.throws(() => setLook('neon'), /no look called "neon"/)
  setLook('classic')
  assert.deepEqual(readColours(), {})
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.BOARD_SETTINGS_FILE, 'utf8')).weather, { name: 'X' })
})

const init = capabilities => ({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities, clientInfo: { name: 'app', version: '1' } } })
const UI = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }
const call = args => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'board_look', arguments: args } })

test('the board carries its look, and only a widget is offered board_look', async () => {
  const make = () => createMcp({ read: async () => [], look: readLook, setLook, version: '1' })
  const plain = make()
  await plain(init({}))
  assert.equal((await plain(call({ look: 'mono' }))).error.code, -32602)
  const widget = make()
  await widget(init(UI))
  assert.equal((await widget(call({ look: 'mono' }))).result.structuredContent.look.look, 'mono')
  const refused = (await widget(call({ look: 'red;}' }))).result
  assert.equal(refused.isError, true)
  assert.equal(refused.structuredContent.look.look, 'mono')
  assert.equal((await widget(call({ look: 'classic', run: 'x' }))).error.code, -32602)
  setLook('classic')
})

test('the Board in the browser changes its look only with its token', async () => {
  const server = createBench(async () => [], { act: async () => '', look: readLook, setLook, token: 'a'.repeat(48) })
  const url = await listen(server, 0)
  try {
    const post = headers => fetch(`${url}api/look`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ look: 'clear' }) })
    assert.equal((await post({})).status, 403)
    assert.equal((await (await post({ 'x-modboard-token': 'a'.repeat(48) })).json()).look.look, 'clear')
    assert.equal((await (await fetch(`${url}blocks.json`)).json()).look.look, 'clear')
  } finally {
    server.close()
    setLook('classic')
  }
})

test('every look is made of real colours, and keeps done, unfinished and failed different', () => {
  assert.deepEqual(LOOKS.map(l => l.name), ['classic', 'mono', 'clear'])
  for (const { name, colours } of LOOKS) {
    assert.deepEqual(coloursFrom(colours), colours, name)
    assert.equal(new Set(['active', 'attention', 'alarm'].map(r => colours[r] ?? ROLES[r])).size, 3, name)
  }
})

// How far apart two colours look (OKLab, x100), as a person with each kind of
// colour blindness sees them (Machado et al. 2009, full strength).
const SEEN = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
const times = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
function lab(hex, kind) {
  const linear = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const seen = times(SEEN[kind], linear).map(c => Math.max(0, Math.min(1, c)))
  const lms = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], seen).map(Math.cbrt)
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms)
}
test('Clear keeps done, unfinished and failed well apart in every kind of colour blindness', () => {
  const { active, attention, alarm } = LOOKS.find(l => l.name === 'clear').colours
  for (const kind of Object.keys(SEEN))
    for (const [a, b] of [[active, attention], [active, alarm], [attention, alarm]]) {
      const [x, y] = [lab(a, kind), lab(b, kind)]
      const apart = 100 * Math.hypot(...x.map((v, i) => v - y[i]))
      assert.ok(apart > 17, `${kind}: ${a} and ${b} are ${apart.toFixed(1)} apart`)
    }
})

test('a tapped look shows at once, and the last tap wins over slower answers', async () => {
  const page = fs.readFileSync(new URL('../lib/web/board.html', import.meta.url), 'utf8')
  const src = page.slice(page.indexOf('let tapped = null'), page.indexOf('// Under the looks: a small'))
  const tiles = LOOKS.map(l => ({ dataset: { look: l.name }, setAttribute: (_, v) => (tiles.find(t => t.dataset.look === l.name).on = v === 'true') }))
  const document = { querySelectorAll: () => tiles, getElementById: () => ({}) }
  const answers = []
  const pickLook = name => new Promise(done => answers.push({ name, done }))
  const { tapLook, gotLook } = new Function('document', 'pickLook', 'wear', `let look = null; const showEdit = () => {}; ${src}; return { tapLook, gotLook }`)(document, pickLook, () => {})
  const on = () => tiles.filter(t => t.on).map(t => t.dataset.look).join()
  const board = name => ({ look: name, colours: {}, looks: LOOKS })
  const tap = name => tapLook(LOOKS.find(l => l.name === name))
  const settle = () => new Promise(r => setImmediate(r))
  // The mark must beat the hover border: a row just tapped is under the pointer.
  assert.match(page, /\.look\[aria-pressed="true"\]:hover:not\(:disabled\) \{ border-color: #F27238 \}/)
  gotLook(board('classic'))
  const saving = tap('mono')
  assert.equal(on(), 'mono')
  tap('classic')
  tap('clear')
  gotLook(board('classic'))
  assert.equal(on(), 'clear')
  gotLook(board('mono'))
  answers[0].done(true)
  await settle()
  assert.equal(on(), 'clear')
  answers[1].done(true)
  await saving
  assert.deepEqual(answers.map(a => a.name), ['mono', 'clear'])
  assert.equal(on(), 'clear')
  // One that can't be saved goes back to what the board has.
  const refused = tap('classic')
  assert.equal(on(), 'classic')
  answers[2].done(false)
  await refused
  assert.equal(on(), 'clear')
})

test('the page and the Claude Code mod know the same roles and ready names', () => {
  const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  const page = read('lib/web/board.html')
  const mod = read('hooks/blocks/colours.tsx')
  const keys = text => [...text.matchAll(/(\w+): \[/g)].map(m => m[1])
  assert.deepEqual(keys(page.match(/const SHADES = \{(.*)\}/)[1]).sort(), [...THEMED].sort())
  assert.deepEqual([...page.match(/const SETS = \{(.*)\}/)[1].matchAll(/(\w+): \[/g)].map(m => m[1]), Object.keys(ROLES))
  const themed = [...mod.match(/const THEMED: Record<\w+, string> = \{(.*)\}/)[1].matchAll(/(\w+): '/g)].map(m => m[1])
  assert.deepEqual(themed.sort(), [...THEMED].sort())
})

test('the page previews a look with the same sample as Claude Code', () => {
  const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')
  const [page, panel] = [read('../lib/web/board.html'), read('../hooks/blocks/preview.tsx')]
  const sample = src => src.match(/const SAMPLE = (\[\n[\s\S]*?\n\])/)[1]
  assert.equal(sample(page), sample(panel))
  const sums = /\b\d (?:in progress|unfinished|failed)(?=['<])/g
  const own = page.slice(page.indexOf('function lookPreview()'), page.indexOf("// Edit's tabs."))
  assert.deepEqual(own.match(sums), panel.match(sums))
})

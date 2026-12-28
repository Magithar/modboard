// board open: the Board in your browser, whether or not it is running. Each
// Board says which one it is (GET /api/which), so another project's, or a
// different program on the port, is never opened by mistake.

import crypto from 'node:crypto'

// Where a Board is looked for, and started: board serve's own port, then the next few.
export const PORTS = Array.from({ length: 10 }, (_, i) => 4477 + i)
// One started for you stops this long after its last page closed.
export const IDLE_MINUTES = 10

// Which Board: its folder, the checkout its To do is read from, and who its
// buttons act for ('' for read-only). A digest, so the page gives no paths away.
export const boardId = (dir, project, me) => crypto.createHash('sha256').update(JSON.stringify([dir, project, me])).digest('hex').slice(0, 16)

// What is on the port: a Board's id, '' for something else, null for nothing.
export async function whoIsOn(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/which`, { signal: AbortSignal.timeout(1000), redirect: 'error' })
    return res.ok ? String((await res.json())?.board ?? '') : ''
  } catch (err) {
    return err?.cause?.code === 'ECONNREFUSED' ? null : ''
  }
}

const wait = ms => new Promise(done => setTimeout(done, ms))

// The page's address: this Board's if it is running, else one start(port) begins.
// start gives { stopped() }, true once it has ended by itself.
export async function findOrStart(id, start, { ports = PORTS, tries = 100 } = {}) {
  const on = await Promise.all(ports.map(whoIsOn))
  const url = port => `http://127.0.0.1:${port}/`
  const running = on.indexOf(id)
  if (running >= 0) return { url: url(ports[running]), started: false }
  const free = on.indexOf(null)
  if (free < 0) throw Object.assign(new Error(`ports ${ports[0]} to ${ports.at(-1)} are all in use; try board serve --open --port <another>`), { code: 2 })
  const child = start(ports[free])
  for (let i = 0; i < tries; i++) {
    // Another board open may have been first to the port: its page is this one too.
    if ((await whoIsOn(ports[free])) === id) return { url: url(ports[free]), started: true }
    if (child.stopped()) break
    await wait(100)
  }
  throw Object.assign(new Error('the board did not start; board serve says why'), { code: 1 })
}

// Ends an idle Board: `end` runs once no page has been connected for `minutes`.
// It counts looks, not the time of day, so a laptop's sleep doesn't end it.
export function endWhenIdle(server, minutes, end, every = 30_000) {
  let quiet = 0
  return setInterval(() => {
    server.getConnections((err, open) => {
      quiet = err || open ? 0 : quiet + every
      if (quiet >= minutes * 60_000) end()
    })
  }, every)
}

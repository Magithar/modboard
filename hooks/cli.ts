import type { EngineInterface } from 'claude-code'

// The board CLI, as this mod runs it: its answer, or its error, as text.
export async function cli($: EngineInterface, args: string[]) {
  const run = await $.process.run(['node', `${$.plugin.root}/bin/board.mjs`, ...args])
  return { ok: run.exitCode === 0, code: run.exitCode, text: (run.exitCode === 0 ? run.stdout : run.stderr || run.stdout).trim() }
}

// A polled value is written only when it changed: each write redraws its
// readers, and a pane redrawn every few seconds for nothing scrolls in jerks.
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

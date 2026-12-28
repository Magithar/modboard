// What needs the person: Access to fix, a failed CI run, and work an agent
// stopped partway, worst first, and which of those were really checked. The
// board page draws it above everything else; the Claude Code mod says the same
// from its own reading (hooks/blocks/needs.tsx).
//
// "All clear" is a claim, so it names what it rests on. A check that is off, or
// has nothing here to read (no GitHub remote), is left out of it. One that is
// on and can't answer (offline, not signed in) makes no claim at all.

export const CI_FAILED = /^(failure|timed_out|startup_failure|action_required)( |$)/

// A check's line, { state, text, quiet } or undefined when it is off:
// 'checked', 'skipped', or 'unknown'. quiet: on by default, not chosen, so
// what it lacks (gh, a sign-in) is not the person's to hear about.
const standing = line => {
  if (!line || line.state === 'empty') return 'skipped'
  if (line.state === 'ok') return 'checked'
  return line.quiet ? 'skipped' : 'unknown'
}

// partway: [{ id, title, by, say }]; say: what to tell an agent, where that is new. tasks: how many tasks the board has at all.
export function needsYou({ ci, access, partway = [], tasks = 0 } = {}) {
  const card = access?.state === 'ok' ? access.access : undefined
  const problems = (card?.problems ?? []).filter(p => p.level !== 'tidy')
  const items = [
    ...problems.map(p => ({ kind: 'access', level: p.level === 'high' ? 'high' : 'review', text: p.text, ...(p.detail ? { detail: p.detail } : {}), ...(p.fix ? { fix: p.fix } : {}) })),
    // "failure · CI · 8 h ago": the workflow, and when.
    ...(ci?.state === 'ok' && CI_FAILED.test(ci.text) ? [{ kind: 'ci', level: 'high', text: ci.text.replace(/^\S+/, 'CI failed') }] : []),
    ...partway.map(t => ({ kind: 'task', level: 'review', id: t.id, text: t.title, ...(t.by ? { by: t.by } : {}), ...(t.say ? { say: t.say } : {}) })),
  ].sort((a, b) => Number(b.level === 'high') - Number(a.level === 'high'))
  // An access block of your own with no card says nothing this can check.
  const checks = [['CI', standing(ci)], ['Access', access?.state === 'ok' && !card ? 'skipped' : standing(access)]]
  const known = tasks > 0 && checks.every(([, s]) => s !== 'unknown')
  return { items, checked: known ? ['Tasks', ...checks.filter(([, s]) => s === 'checked').map(([name]) => name)] : [] }
}

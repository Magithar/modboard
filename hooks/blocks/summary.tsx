import type { Block } from './types'
import { handoffWaiting } from './attention'
import { YELLOW } from './board'
import { waitsOnYou } from './needs'

// The line's main part: do I need to do anything? First how many things need
// you, the same ones the panel lists under Needs you, yellow, or red with
// anything urgent in it. Then what can be claimed now and what is being worked
// on, in the panel's words. A task waiting on another is left to the panel:
// there is nothing to do about it yet. So is a claim gone idle, since its
// lease frees it on its own.
export const summary: Block = {
  name: 'summary',
  band: c => {
    const { ui: { Box, Text, Button }, tasks, act } = c
    const you = waitsOnYou(c)
    const working = tasks.filter(t => t.status === 'claimed').length
    const ready = tasks.filter(t => t.status === 'todo' && !handoffWaiting(t) && !t.waitingOn?.length).length
    const color = you.urgent ? 'error' : YELLOW
    // Everything bold on the line is a button: this opens the panel, whose
    // first lines are what it counts.
    const alert = you.count ? { text: `● ${you.count} need${you.count === 1 ? 's' : ''} you`, tree: (
      <Button key="needs-you" plain onPress={act.openBoard}>
        <Text bold color={color}>{`● ${you.count} need${you.count === 1 ? 's' : ''} you`}</Text>
      </Button>
    ) } : null
    const counts = [
      ready ? { text: `${ready} ready`, tree: <Text dimColor>{`${ready} ready`}</Text> } : null,
      working ? { text: `${working} in progress`, tree: <Text color="success">{`${working} in progress`}</Text> } : null,
    ].filter(p => p !== null)
    const form = (parts: { text: string; tree: any }[]) => ({
      tree: <Box flexShrink={0}>{parts.flatMap((p, i) => (i ? [<Text dimColor> · </Text>, p.tree] : [p.tree]))}</Box>,
      width: parts.reduce((n, p) => n + p.text.length, 0) + 3 * (parts.length - 1),
    })
    if (!alert) return counts.length ? [form(counts)] : null
    // On a short line it outlasts the counts.
    return counts.length ? [form([alert, ...counts]), form([alert])] : [form([alert])]
  },
}

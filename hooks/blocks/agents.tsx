import { heldFor } from './attention'
import type { Block } from './types'

// Is an agent connected? As on the page: each by name, in name order so
// none moves, one a line: a green ● for one seen in the last 90 seconds, or a grey ○
// and when it was last seen. A Claude Code session checks in every minute;
// Codex doesn't, so grey isn't "gone": the board drops an agent when it is.
// Who is on what is Tasks' to say. Its name is bold, as every heading's;
// the rest is grey, since none of it is pressable, and the dots say who is active.
const ACTIVE_MS = 90_000

export const agents: Block = {
  name: 'agents',
  about: 'who is connected',
  pane: ({ ui: { Box, Text }, agents: list, who, now }) => {
    if (!list.length) return null
    const seen = [...list]
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
      .map(a => ({ name: a.name, lastSeen: a.lastSeen, quiet: now - Date.parse(a.lastSeen) }))
    return (
      <Box flexDirection="column">
        <Text bold>Agents</Text>
        {seen.map(({ name, lastSeen, quiet }) => {
          const active = quiet < ACTIVE_MS
          return (
            <Box key={`live-${name}`} paddingLeft={2}>
              <Text color={active ? 'success' : undefined} dimColor={!active}>
                {active ? '● ' : '○ '}
              </Text>
              <Text dimColor wrap="truncate">{`${name === who ? `${name} (this chat)` : name}${active ? '' : ` seen ${heldFor(lastSeen, now)} ago`}`}</Text>
            </Box>
          )
        })}
      </Box>
    )
  },
}

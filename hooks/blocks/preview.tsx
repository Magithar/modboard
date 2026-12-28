import type { Ctx } from './types'
import { YELLOW } from './board'
import { DOTS_WIDTH } from './colours'
import { label } from './tasks'

// Under the looks: a small made-up board in the look that is on, so a press
// shows what it changed, and its first line says what the dots stand for. Only
// what a look changes is in it. Drawn with the pane's own colours and parts. It is
// only a sample: nothing in it is pressed, and nothing in it is the person's.
const SAMPLE = [
  ['bug', 'Login loops'],
  ['feature', 'Export to CSV'],
  ['review', 'Check the export'],
] as const

export function Preview(ui: Ctx['ui']) {
  const { Box, Text } = ui
  return (
    <Box key="look-preview" flexDirection="column">
      <Text wrap="truncate">
        <Text color="success">2 in progress</Text>
        <Text dimColor> · </Text>
        <Text color={YELLOW}>1 unfinished</Text>
        <Text dimColor> · </Text>
        <Text color="error">1 failed</Text>
      </Text>
      {SAMPLE.map(([kind, title]) => (
        <Box key={`preview-${kind}`}>
          <Box width={DOTS_WIDTH} flexShrink={0}>
            <Text color={label(`kind=${kind}`).color}>{kind}</Text>
          </Box>
          <Text wrap="truncate">{title}</Text>
        </Box>
      ))}
    </Box>
  )
}

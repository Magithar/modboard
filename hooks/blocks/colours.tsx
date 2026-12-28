import { pressable, type Ctx } from './types'

// The board's colours, by what they mean. A block names a meaning, never a
// colour of the person's: 'success', YELLOW, 'error', a kind's colour, or
// dimmed for grey. painted(), below, turns each into their look's colour,
// so one choice changes every place that means the same thing. The choices are
// in modBOARD's settings (lib/colours.mjs), which the Board page follows too.
export type Role = 'text' | 'muted' | 'active' | 'attention' | 'alarm' | 'feature' | 'bug' | 'review'
// The looks there are, as the board gives them (lib/colours.mjs).
export type Look = { name: string; about: string; colours: Colours }
export type Looks = { colours: Colours; look: string; looks: Look[] }
// What the person chose, by name ("blue", "#ff8800"); a role left out has its default.
export type Colours = Partial<Record<Role, string>>

// The logo's green. It is fixed: no look changes it.
export const LOGO = 'logo'
// What to press: a fix, undo, set alarm. Fixed too, so it looks pressable in
// every look, grey ones included. No kind has this blue.
export const PRESS = 'press'
const PRESS_BLUE = '#4F86B8'
// The empty part of a bar: dimmed even in a chosen grey, or the bar would look full.
export const TRACK = 'track'
// The kinds the board knows, the same as the board page's tag chips.
export const KINDS: Record<string, string> = { feature: '#C0509A', bug: '#D64545', review: '#8A7BC0' }

// The colour a block writes for each role. Text and grey have none: they are
// text with no colour, plain or dimmed.
const WRITTEN: Record<string, Role> = { success: 'active', warning: 'attention', error: 'alarm', [KINDS.feature!]: 'feature', [KINDS.bug!]: 'bug', [KINDS.review!]: 'review' }

// Names that are a colour of the person's Claude Code theme, so they stay
// readable when it turns light or dark. Any other
// name (cyan, #ff8800) is drawn as it is in every theme.
export const THEMED: Record<string, string> = { green: 'success', yellow: 'warning', red: 'error', blue: 'ide', violet: 'autoAccept', teal: 'planMode', pink: 'bashBorder', orange: 'claude' }
const drawn = (name: string) => THEMED[name] ?? name
// The same names for an image, which can't ask the theme: mid shades that read
// on light and dark.
const INKS: Record<string, string> = { green: '#2ea55a', yellow: '#cf9500', red: '#D64545', blue: '#3f97e0', violet: '#8A7BC0', teal: '#2a9d8f', pink: '#d6589b', orange: '#F27238' }
export const alertInk = (k: Colours) => INKS[k.attention ?? 'yellow'] ?? k.attention!
// A colour to draw as it is, whatever look is on: another look's sample.
const EXACT = '='

// The surface's Text, in the person's colours. Both displays give it to every
// block, so a new block follows the choices without knowing of them.
export function painted(Text: any, k: Colours) {
  const colour = (written: string) => {
    if (written === LOGO) return 'success'
    if (written === PRESS) return PRESS_BLUE
    if (written.startsWith(EXACT)) return written.slice(EXACT.length)
    const chosen = k[WRITTEN[written] as Role]
    return chosen ? drawn(chosen) : written
  }
  return (props: any, ...kids: any[]) => {
    const { children, ...rest } = props ?? {}
    if (rest.color === TRACK) rest.color = k.muted ? drawn(k.muted) : undefined
    else if (rest.color) rest.color = colour(rest.color)
    else if (rest.dimColor) {
      if (k.muted) Object.assign(rest, { color: drawn(k.muted), dimColor: false })
    } else if (k.text && !rest.backgroundColor) rest.color = drawn(k.text)
    if (rest.backgroundColor) rest.backgroundColor = colour(rest.backgroundColor)
    return <Text {...rest}>{children ?? kids}</Text>
  }
}

export const capital = (name: string) => name[0]!.toUpperCase() + name.slice(1)

// The dots' column. The sample under the looks (preview.tsx) uses it too, so its
// titles start where the looks' names do.
export const DOTS_WIDTH = 8

// The Look tab: a row a look, its done, unfinished and failed as dots, then its
// name and what it is. Pressed anywhere, it is on. The one that is on is in
// the logo's orange, as a ticked block is. Fixed widths, so the names line up
// in the desktop's proportional font too.
export function LookTab({ Box, Button, Text }: Omit<Ctx['ui'], 'Link' | 'Svg'>, surface: string, { look, looks }: Looks, on: string, pick: (name: string) => unknown) {
  const dots = ({ colours: k }: Look) =>
    (['success', 'warning', 'error'] as const).map(w => {
      const chosen = k[WRITTEN[w]!]
      return <Text color={EXACT + (chosen ? drawn(chosen) : w)}>{'● '}</Text>
    })
  return (
    <Box flexDirection="column">
      {looks.map(l => {
        const press = (key: string, text: any) => pressable({ ui: { Box, Button }, surface } as any, key, () => pick(l.name), text)
        const now = l.name === look
        const style = { color: now ? on : undefined, dimColor: !now, wrap: 'truncate' as const }
        return (
          <Box key={`row-${l.name}`}>
            <Box width={DOTS_WIDTH} flexShrink={0}>
              {press(`look-${l.name}-dots`, dots(l))}
            </Box>
            <Box width={10} flexShrink={0}>
              {press(`look-${l.name}`, <Text {...style} bold={now}>{capital(l.name)}</Text>)}
            </Box>
            {press(`look-${l.name}-about`, <Text {...style}>{l.about}</Text>)}
          </Box>
        )
      })}
      {look ? null : (
        <Box marginTop={1}>
          <Text dimColor wrap="truncate">Now: your own, set with board colours</Text>
        </Box>
      )}
    </Box>
  )
}

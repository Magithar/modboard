// The board's colours, by what they mean: the roles there are and what counts
// as a colour. The choices are kept in your settings (lib/ready-blocks.mjs
// readColours, setColours), so every display follows them: the Board page
// (lib/web/board.html) and the Claude Code mod (hooks/blocks/colours.tsx).
// Each draws a name in its own shades; test/colours.test.mjs keeps the three
// lists of names the same.
//
// People pick a look: three sets, made so that done, unfinished and failed stay
// easy to tell apart. One colour at a time is for a terminal (board colours).

// Each role's default, by name. Choosing it is the same as choosing nothing.
export const ROLES = { text: 'terminal', muted: 'grey', active: 'green', attention: 'yellow', alarm: 'red', feature: 'soft pink', bug: 'soft red', review: 'soft violet' }

// Drawn in shades that suit light and dark.
export const THEMED = ['green', 'yellow', 'red', 'blue', 'violet', 'teal', 'pink', 'orange']
// Drawn as they are in both, as #hex and rgb() are.
export const PLAIN = ['black', 'white', 'cyan', 'magenta', 'gray', 'grey']

// Classic is the defaults, so choosing it is also the reset. Mono keeps colour
// for what needs you. Clear is for colour-blind people: its three stay apart
// in every kind (test/colours.test.mjs measures it) and are the same exact colours on
// light and dark, so its red is one that reads on both.
export const LOOKS = [
  { name: 'classic', about: 'the colours you know', colours: {} },
  { name: 'mono', about: 'grey until something needs you', colours: { active: 'grey', feature: 'grey', bug: 'grey', review: 'grey' } },
  { name: 'clear', about: 'made for colour blindness', colours: { active: '#3f97e0', attention: '#dba000', alarm: '#d74169', feature: '#3f97e0', bug: '#d74169', review: 'grey' } },
]
const sameColours = (a, b) => Object.keys(ROLES).every(r => a[r] === b[r])
// The look these colours are, or '' for a set of your own.
export const lookOf = colours => LOOKS.find(l => sameColours(l.colours, colours))?.name ?? ''

// What a person picked or typed, as the name to keep: '' for the role's
// default, null for what is not a colour.
export function colourOf(role, input) {
  if (typeof input !== 'string') return null
  const v = input.trim().toLowerCase()
  if (!v) return null
  if (v === ROLES[role] || v === 'default' || (role === 'muted' && v === 'gray')) return ''
  if (THEMED.includes(v) || PLAIN.includes(v) || /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(v)) return v
  const rgb = v.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/)
  return rgb && rgb.slice(1).every(n => Number(n) <= 255) ? `rgb(${rgb.slice(1).join(',')})` : null
}

// Kept choices, less anything that is not a role or a colour.
export function coloursFrom(kept) {
  const out = {}
  if (kept && typeof kept === 'object')
    for (const role of Object.keys(ROLES)) {
      const name = colourOf(role, kept[role])
      if (name) out[role] = name
    }
  return out
}

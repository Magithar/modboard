# Contributing to modboard

Thanks for helping. modboard is small on purpose: one CLI with no
dependencies, an engine that holds every rule, and blocks around it. Most
contributions are a new block, a fix, or clearer wording, and all three are
welcome.

## Set up

You need Node.js 18 or newer. For the Claude Code mod, you also need Claude
Code 2.1.295 or newer.

```bash
git clone https://github.com/Magithar/modboard.git
cd modboard
npm link                                # puts your copy's `board` on your PATH
claude --plugin-dir "$PWD"              # runs your copy of the mod
```

There is nothing to install: the CLI and engine use only Node's standard
library.

If you run `board setup` on this machine, say no to Claude Code: your
session already loads the mod from your copy with `--plugin-dir`, and
installing it as well would load it twice.

## Before you open a pull request

Run all three, and make sure they pass:

```bash
npm test                    # the CLI and the storage contract
claude plugin test .        # the mod: the line, the panel, tools, settings
claude plugin validate .    # the mod's manifest and hooks
```

Then:

- **Add a test for new behavior.** CLI and engine tests live in `test/`,
  mod tests in `tests/`. A fix should come with the test that would have
  caught it.
- **Update `CHANGELOG.md`** under a new "Unreleased" heading for anything a
  user would notice.
- **Update the docs** if you change a command, a setting or what the display
  shows: `docs/REFERENCE.md` has them all, and the README only what a newcomer
  needs.
- **If you change a diagram**, edit its `.txt` in `docs/` and run
  `node docs/render.mjs` to rebuild the images. Never edit the `.png` by hand.
- **If you change what the line or the panel draws**, update the pictures
  that show it: `node docs/band.mjs` for the line, `node docs/pane.mjs` for
  the panel as it opens, the list of blocks, From task.md, the clock,
  Project and Access, and `node docs/page.mjs` for the page (it seeds a demo
  board of its own).
  All need Google Chrome.
- **The live demo** (`docs/board-live.gif`) is re-recorded with
  `node docs/live.mjs`: two real Claude Code sessions on a demo project of
  its own, recorded and cut to a GIF in one go. It uses about a minute of
  your Claude usage in each session, and each take differs, so look at the
  GIF before you keep it. `node docs/live.mjs --cut <take>` cuts a take again
  without recording. It also needs ffmpeg.

## Where things go

| You want to | Change |
|---|---|
| Change a rule (claims, leases, handoffs, names) | `lib/engine.mjs`, with a test in `test/cli.test.mjs` |
| Change a CLI command or its output | `bin/board.mjs` |
| Keep the board somewhere new | a storage block: see below |
| Add or change a ready-made block, or how your settings are kept | `lib/ready-blocks.mjs`, with a test in `test/ready-blocks.test.mjs`. Change settings only through `changeSettings`, which holds the lock (`lib/lock.mjs`) and refuses a broken file |
| Give a command's output a card of its own on the page, as Access has | the command prints JSON as its second line; check and limit every field in `lib/block-data.mjs` (`accessCard`), draw it in `lib/web/board.html`, and test both in `test/renderers.test.mjs`. Anything it doesn't know must still show as the plain first line |
| Show something new in Claude Code | a display block: see below |
| Change the mod's tools, heartbeat or settings | `hooks/register.tsx`, `.claude-plugin/plugin.json` |
| Change the page or `board mcp` (Codex, Claude Desktop) | `lib/web/board.html`, `lib/mcp.mjs`, `lib/board-actions.mjs`; the contract is `lib/block-data.mjs` |
| Change the Codex plugin | `integrations/codex/`, listed by `.agents/plugins/marketplace.json`. Its skill is a copy: after editing `skills/modboard`, run `cp -R skills/modboard integrations/codex/skills/`, and keep its version the package's (`test/codex-plugin.test.mjs` checks both) |

<details>
<summary><b>Project structure</b></summary>

<br/>

```
modboard/
├── bin/board.mjs            # the one CLI every agent uses
├── lib/
│   ├── engine.mjs           # the rules: claims, leases, handoffs, checks, names, the ledger
│   ├── load-store.mjs       # finds the storage block that config.json names
│   ├── store-file.mjs       # the built-in storage block: a folder
│   ├── taskfile.mjs         # reads a project's task file and its priorities
│   ├── contract.mjs         # the tests every storage block must pass
│   ├── block-data.mjs       # one block contract that every display draws
│   ├── ready-blocks.mjs     # the ready-made blocks, your own, and your settings
│   ├── lock.mjs             # one change at a time to your settings, alarms and timer
│   ├── needs.mjs            # what counts as Needs you, on every display
│   ├── colours.mjs          # the three looks, and board colours
│   ├── help.mjs             # board help
│   ├── open.mjs             # board open: starts the page and opens your browser
│   ├── web/board.html       # the page: in the browser and in every app
│   ├── serve.mjs            # board serve: the page in your browser
│   ├── mcp.mjs              # board mcp: the board as an MCP App (Codex, Claude Desktop)
│   ├── sidecar.mjs          # Antigravity's side panel
│   ├── sync.mjs             # tells every display the moment something changes
│   ├── setup.mjs            # board setup: connects every app on this machine
│   └── alarms.mjs timer.mjs # the alarms and the timer every display shares
├── examples/
│   └── store-memory.mjs     # a complete storage block in about 20 lines
├── hooks/
│   ├── register.tsx         # the Claude Code mod: tools, heartbeat, the line, the panel
│   ├── blocks/              # one file per display block, listed in index.ts
│   └── sounds/alarm.wav     # the alarm's chime, made by docs/alarm.mjs
├── .claude-plugin/
│   ├── plugin.json          # the mod's manifest and settings
│   └── marketplace.json     # lets claude plugin install (and board setup) install the mod
├── integrations/
│   ├── codex/               # the Codex plugin: the board server and the skill
│   └── antigravity/         # the Antigravity side panel
├── skills/modboard/         # the skill that teaches agents to work from the board
├── test/                    # CLI and store contract tests (npm test)
├── tests/                   # mod tests (claude plugin test .)
├── CHANGELOG.md             # what changed in each version
├── ROADMAP.md               # what's planned next
├── CONTRIBUTING.md          # how to contribute
└── docs/
    ├── TUTORIAL.md          # from install to two agents sharing a board
    ├── REFERENCE.md         # every part, setting and block
    ├── HOSTS.md             # the board in each app, by hand
    ├── AGENT-SETUP.md       # what an agent does to set modBOARD up in a project
    ├── system.txt  .png     # how it fits together
    ├── blocks.txt  .png     # how blocks work
    ├── render.mjs           # rebuilds each diagram from its .txt
    ├── alarm.mjs            # makes the alarm's chime from sine tones (no samples)
    ├── band.mjs    .png     # the line's image
    ├── pane.mjs             # draws pane-*.png, blocks-*.png, taskfile-*.png, clock-ringing.png
    ├── page.mjs             # draws page-*.png and cli.png from a demo board: wide, in a side panel, in a chat, Edit, and a terminal
    ├── host-*.png           # screenshots of the board in Codex, Antigravity, Claude Desktop and the Code tab
    ├── blocks-*.png         # the list of blocks: the Blocks and Order tabs
    ├── pane-clock.png       # the pixel clock, and clock-ringing.png as it rings
    ├── pane-access.png      # Access, opened, under Needs you
    ├── pane-checks.png      # Project: two blocks of your own, then the ready-made ones
    ├── live.mjs             # records two real Claude Code sessions and cuts them to a GIF
    ├── demo/                # the earlier three-session recording, with its captions
    ├── board-live.gif       # the live recording in the README
    ├── pane-*.png           # screenshots of the panel
    ├── taskfile-*.png       # From task.md, at P0 and at all (drawn by pane.mjs)
    └── logo.png             # the modBOARD logo
```

</details>

## Adding a block

[Make your own block](docs/REFERENCE.md#make-your-own-block) in the reference
walks through each kind.

- **A storage block** (an adapter) usually belongs in its own package, such
  as `modboard-postgres`, not in this repo. It must pass the contract tests in
  `modboard/lib/contract.mjs`. Open an issue if you'd like it listed in the
  reference.
- **A display block** goes in `hooks/blocks/` as its own file, listed in
  `hooks/blocks/index.ts`. Add tests in `tests/pane.test.tsx` for what it
  shows, including when it shows nothing. The line never wraps, so give it a
  narrower form and check it fits.
- **A block that only shows a command's output** needs no code at all:
  `board blocks add` shows it in every app, and the `blocks` setting in
  Claude Code alone.

## Style

- **It's one board.** People read "the board"; its parts are the line, the
  panel and the page. `test/names.test.mjs` fails on the old names.
- **Plain words in anything a person reads**: the line, the panel, the page, CLI output,
  docs. "Unfinished", not "released with handoff". The CLI flags and the
  tools keep the precise terms (claim, lease, handoff), because agents act on
  them.
- **Say a thing once.** If the heading or the order already says it, the row
  doesn't: under "In progress", a row names only who ("claude 2").
- **Colour only when something needs the person**: theme `warning` from
  70%, `error` from 90%, and alerts. Green is kept for the `modBOARD` logo
  and for work that is moving (`1 in progress`), never for "fine". A task's kind
  is the one exception, in soft colours that stay quieter than the yellow.
- **Blue is what you press** in the panel: `start`, `clear`, a fix. Draw it with
  `link` and `PRESS`, so every link looks the same under the pointer, in a box with
  a `key` of its own. Use blue for nothing else.
- **Bold means it opens**: the group headings, and a task title with a
  handoff, which carries the headings' arrow (`▾`/`▸`). Other titles are
  plain white.
- **Fold, don't cut.** A long list is a heading with its count
  (`▸ Ready · 12`); opened, it shows every row and the panel scrolls.
  Work that needs the person starts open.
- **One look for one idea.** Anything that fills up uses the bar in
  `hooks/blocks/meter.tsx`: the context and the 5-hour limit both do.
- **No new dependencies** in the CLI or engine.
- **Commit messages** say what changed and why, in a short first line and,
  where it helps, a few lines below it.

## Reporting a problem

Open an issue at [Magithar/modboard](https://github.com/Magithar/modboard/issues)
with what you ran, what you expected and what happened. Include the output of
`board doctor` if the board's state looks wrong.

By contributing, you agree that your contributions are licensed under the
project's [MIT license](LICENSE).

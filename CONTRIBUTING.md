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
claude plugin test .        # the mod: modBar, modPanel, tools, settings
claude plugin validate .    # the mod's manifest and hooks
```

Then:

- **Add a test for new behavior.** CLI and engine tests live in `test/`,
  mod tests in `tests/`. A fix should come with the test that would have
  caught it.
- **Update `CHANGELOG.md`** under a new "Unreleased" heading for anything a
  user would notice.
- **Update the README** if you change a command, a setting or what the
  display shows.
- **If you change a diagram**, edit its `.txt` in `docs/` and run
  `node docs/render.mjs` to rebuild the images. Never edit the `.png` by hand.
- **If you change what modBar or modPanel draws**, update the pictures
  that show it: `node docs/band.mjs` for modBar, `node docs/pane.mjs` for
  modPanel as it opens, the list of blocks, the To do list, the pixel clock
  and Checks, and `node docs/page.mjs` for the Board (it seeds a demo
  board of its own).
  All need Google Chrome.
- **The live demo** (`docs/board-live.gif`) is re-recorded with
  `node docs/live.mjs`: three real Claude Code sessions on a demo project of
  its own, recorded and cut to a GIF in one go. It uses a few minutes of
  your Claude usage, and each take differs, so look at the GIF before you
  keep it. It also needs ffmpeg.

## Where things go

| You want to | Change |
|---|---|
| Change a rule (claims, leases, handoffs, names) | `lib/engine.mjs`, with a test in `test/cli.test.mjs` |
| Change a CLI command or its output | `bin/board.mjs` |
| Keep the board somewhere new | a storage block: see below |
| Add or change a ready-made block, or how your settings are kept | `lib/ready-blocks.mjs`, with a test in `test/ready-blocks.test.mjs`. Change settings only through `changeSettings`, which holds the lock (`lib/lock.mjs`) and refuses a broken file |
| Give a command's output a card of its own on the Board, as Access has | the command prints JSON as its second line; check and limit every field in `lib/block-data.mjs` (`accessCard`), draw it in `lib/web/board.html`, and test both in `test/renderers.test.mjs`. Anything it doesn't know must still show as the plain first line |
| Show something new in Claude Code | a display block: see below |
| Change the mod's tools, heartbeat or settings | `hooks/register.tsx`, `.claude-plugin/plugin.json` |
| Change the Board (the widget) or `board mcp` (Codex, Claude Desktop) | `lib/web/board.html`, `lib/mcp.mjs`, `lib/board-actions.mjs`; the contract is `lib/block-data.mjs` |
| Change the Codex plugin | `integrations/codex/`, listed by `.agents/plugins/marketplace.json`. Its skill is a copy: after editing `skills/modboard`, run `cp -R skills/modboard integrations/codex/skills/`, and keep its version the package's (`test/codex-plugin.test.mjs` checks both) |

## Adding a block

The README's [Make your own block](README.md#make-your-own-block) walks
through each kind.

- **A storage block** (an adapter) usually belongs in its own package, such
  as `modboard-postgres`, not in this repo. It must pass the contract tests in
  `modboard/lib/contract.mjs`. Open an issue if you'd like it listed in the
  README.
- **A display block** goes in `hooks/blocks/` as its own file, listed in
  `hooks/blocks/index.ts`. Add tests in `tests/pane.test.tsx` for what it
  shows, including when it shows nothing. modBar never wraps, so give it a
  narrower form and check it fits.
- **A block that only shows a command's output** needs no code at all:
  `board blocks add` shows it in every app, and the `blocks` setting in
  Claude Code alone.

## Style

- **Plain words in anything a person reads**: modBar, modPanel, the Board, CLI output,
  docs. "Unfinished", not "released with handoff". The CLI flags and the
  tools keep the precise terms (claim, lease, handoff), because agents act on
  them.
- **Say a thing once.** If the heading or the order already says it, the row
  doesn't: under "In progress", a row names only who ("claude 2").
- **Colour only when something needs the person**: theme `warning` from
  70%, `error` from 90%, and alerts. Green is kept for the `modBOARD` logo
  and for work that is moving (`1 active` on modBar, `1 in progress` on
  modPanel), never for "fine". A task's kind
  is the one exception, in soft colours that stay quieter than the yellow.
- **Bold means it opens**: the group headings, and a task title with a
  handoff, which carries the headings' arrow (`▾`/`▸`). Other titles are
  plain white.
- **Fold, don't cut.** A long list is a heading with its count
  (`▸ Not started · 12`); opened, it shows every row and modPanel scrolls.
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

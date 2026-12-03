# modBOARD in each app

Every app reaches the board one of two ways:

- **The `board` CLI.** Any agent that can run a shell command can claim,
  note, hand off and finish tasks. This is how agents work from the board,
  everywhere. `docs/AGENT-SETUP.md` sets a project up for it.
- **`board mcp`.** A local MCP server that shows the board. An app that
  draws MCP Apps shows it as a live widget, with Claim, Note and Release
  buttons for the person; an app that doesn't gets the same board as text.

Both need the CLI installed: `npm install -g modboard`.

**The quick way: `board setup`.** Run it once in your project. It finds the
apps below that you have and connects each one you say yes to, so you don't
need the per-app steps. Or ask any agent to *"set up the board"*: it shows
you the list and, once you say yes, runs `board setup --yes`. The steps below
are here for doing it by hand, and for what each
app does. After `npm update -g modboard`, run `board setup` again: it updates
each app that still holds the old version.

**After an update, restart each app once.** Apps keep the board page they
loaded. Each new version of the page has a new address
(`ui://modboard/board-<hash>.html`), so an app fetches it again when it next
starts, but not while it is still running.

Nothing is listed as working until it has been tried in that app. "Not yet
tried" means the setup below follows the app's own documentation, and no
more.

| App | How | Board as | Tried |
|---|---|---|---|
| Claude Code | the modBOARD mod (`/plugin install`) | band and `/board` pane | yes |
| Claude desktop app (Code tab) | the mod, below (`board launch` also opens the page in the browser pane) | live widget beside the session, buttons | yes (2026-11-29) |
| Any browser | `board serve --open` | the live board page, buttons | yes |
| Codex desktop app | the Codex plugin, below | live widget, buttons | yes, as the plugin: widget, Claim and Release |
| Codex CLI | the Codex plugin, below | text | yes |
| Claude Desktop | its MCP config, below | live widget, buttons | yes |
| VS Code (Copilot Chat) | `.vscode/mcp.json`, below | widget, per VS Code's MCP Apps support | not yet |
| Antigravity | the modBOARD panel (`board antigravity`), below | live board in the side pane, buttons | yes (2026-11-26): the board shows, Claim reaches the board |
| Goose | a command-line extension | widget, per Goose's MCP Apps support | not yet (not installed here) |
| OpenClaw | `openclaw mcp add` | unknown | not yet (not installed here) |
| Gemini CLI | — | — | no: it has stopped working for individual Google accounts, which now go to Antigravity |
| Cursor, Aider, Amp, OpenCode, any shell agent | the `board` CLI and `docs/AGENT-SETUP.md` | text, from `board list` | the CLI works anywhere a shell does |

Every app draws the same page. In a side panel it narrows to this: the
task's ID and kind, then its title under them, and the cards in two columns.

<img src="page-panel.png" width="340" alt="The board page at side-panel width: Tasks with three in progress and two unfinished handoffs, then Timer and Weather side by side, then To do"/>

## Codex (desktop app and CLI)

```bash
npm install -g modboard
codex plugin marketplace add Magithar/modboard
codex plugin add modboard@modboard
```

Restart the ChatGPT app, then ask "show the board". The plugin brings two
things: the board server (`board mcp`) and the skill that teaches Codex to
work from the board. Codex asks before it calls a plugin's tool; allow
modboard's.

![Codex with the chat on the left, where "show board" opened modBOARD, and the board in the side panel on the right: Tasks with two not started and Claim buttons, Clock, and Project with the branch, git changes, CI, pull requests and tests](host-codex.png)

**Blocks** (top right of the board) picks what shows, for every app at once:

<img src="host-codex-blocks.png" alt="The Blocks sheet in Codex: To do under Work; Clock, Timer and Weather under Time; Branch, Git Changes, CI, Pull Requests and Tests under Project; Limits, Context and Live under Agents; Cancel and Save"/>

What we learned installing it (Codex 0.172), which is why the plugin is the
way it is:

- A plugin's local server starts in the session's project folder, so
  `board mcp` finds that project's board with nothing to configure.
- `${PLUGIN_ROOT}` is not expanded in the server's command, and a symlink in
  the plugin is not copied on install. So the server is the installed
  `board` command, and the skill is a real copy (`test/codex-plugin.test.mjs`
  keeps it equal to `skills/modboard`).
- The widget's buttons go through `board_act`, which Codex keeps from the
  model: asked for its modboard tools, Codex names only `board_view`.

Without the plugin, `codex mcp add modboard -- board mcp` adds just the
server. Use one or the other: both are named `modboard`.

## Claude Desktop

Claude Desktop starts its servers in `/`, so name the project with `--dir`.
In `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "modboard": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/modboard/bin/board.mjs", "mcp", "--dir", "/path/to/your/project"]
    }
  }
}
```

Use absolute paths: Claude Desktop doesn't load your shell's PATH (nvm,
Homebrew). One entry shows one project's board. Restart Claude, then ask in
a chat "show the board".

![Claude Desktop with a chat on the left, where "show board" opened modBOARD, and the board in the side pane on the right: Tasks with two waiting and 21 completed, Project with the branch, git changes, CI, pull requests and tests, then Limits and Context](host-claude-desktop.png)

![The Blocks sheet in Claude Desktop: To do under Work; Clock, Timer and Weather under Time; Branch, Git Changes, CI, Pull Requests and Tests under Project; Limits, Context and Live under Agents; Cancel and Save](host-claude-desktop-blocks.png)

![Further down the pane: Limits, Context, and the project's To do list with its priorities and kinds](host-claude-desktop-todo.png)

## Claude desktop app (Code tab)

The Code tab loads the same plugins as Claude Code, so the mod (`board setup`,
or `/plugin install`) is all it needs. Ask "show board": the board opens as a
live widget in the pane beside the session, with the same Blocks and buttons.

![The Claude desktop app's Code tab: the session on the left, where "show board" opened modBOARD, and the board in the pane on the right: Tasks, Project, Limits and Context](host-claude-code-tab.png)

![The Blocks sheet in the Code tab's pane](host-claude-code-tab-blocks.png)

![Further down the pane: Limits and the project's To do list](host-claude-code-tab-todo.png)

## VS Code (not yet tried)

VS Code draws MCP Apps in Copilot Chat. In the project, `.vscode/mcp.json`:

```json
{
  "servers": {
    "modboard": { "type": "stdio", "command": "board", "args": ["mcp", "--dir", "${workspaceFolder}"] }
  }
}
```

## Antigravity

Antigravity doesn't draw MCP Apps, but it runs plugins with a side panel.
modBOARD ships one:

```bash
board antigravity
```

Then in Antigravity: **Customizations → Installed**, turn **modboard** on
(off and on again after an update), and in a conversation open **⋮ →
Plugins → modBOARD**. The panel is the same page Codex and Claude Desktop
draw, in Antigravity's theme, with the same buttons. It follows
Antigravity's light or dark setting, so the page's own light and dark button
is hidden there.

![Antigravity with a conversation on the left and the modBOARD panel on the right: Tasks with two not started and Claim buttons, Clock, and Project with the branch, git changes, CI, pull requests and tests](host-antigravity.png)

![The Blocks sheet in Antigravity's panel: To do under Work; Clock, Timer and Weather under Time; Branch, Git Changes, CI, Pull Requests and Tests under Project; Limits, Context and Live under Agents](host-antigravity-blocks.png)

![Further down the panel: Limits with Antigravity's own usage, Context, and the project's To do list with its priorities and kinds](host-antigravity-todo.png)

It shows the board of the conversation's project when that folder has one;
otherwise (Antigravity's CLI Project, the welcome screen, a folder without
a board) it shows the default board: the project you ran `board antigravity`
in, or `board antigravity --dir <project>`.

How it works: the panel's server (`lib/sidecar.mjs`) starts `board mcp` for
that project and passes the page's calls through, only `board_view` and
`board_act`, on requests that carry the panel's token, so no other program
or page on the machine can read the board or press its buttons through it.
`board antigravity` records where modboard is installed, so updating
modboard updates the panel.

Antigravity can also reach the board as an MCP server, as text for its
model: add `"modboard": { "command": "board", "args": ["mcp", "--dir",
"/path/to/your/project"] }` under `mcpServers` in
`~/.gemini/config/mcp_config.json`, then quit and reopen Antigravity. Its
model then sees `board_view` only.

## Goose and OpenClaw (not yet tried)

Both run local MCP servers: add `board` with the arguments `mcp --dir
/path/to/your/project` (Goose: `goose configure`, a command-line extension;
OpenClaw: `openclaw mcp add modboard --command board --arg mcp --arg --dir
--arg /path/to/your/project`). Goose draws MCP Apps; OpenClaw's support for
them isn't documented.

## Who can press the buttons

The buttons go through tools that act for the person: `board_act` (Claim,
Note, Release), `board_blocks` (the Blocks list), `board_size` (a card's
width), `board_weather`,
`board_alarms` (the Clock and Timer blocks) and `board_changes` (staying in
step, below). MCP Apps marks them for the widget only, but not every app
keeps them from its model: Antigravity handed one to its model. So `board
mcp` offers them only to an app that says, when it connects, that it draws
MCP Apps (the `io.modelcontextprotocol/ui` extension). Codex's desktop app
and Claude Desktop say so, and their buttons work; the Codex CLI doesn't,
and its model sees only `board_view`. Antigravity's panel reaches them
through its own bridge (`lib/sidecar.mjs`), which passes only `board_*`
tools and names itself, so `board mcp` treats it as a display, never an
agent.

Two tools are for agents: `board_alarm` (ring the person, with a note) and
`board_timer` (start or stop the shared timer). They are offered to every
agent except Claude Code, where the mod gives its own, and never to
Antigravity's panel.

## Staying in step

A change shows on every display at once, whoever made it:

- **The board page** (`board serve`, and the Claude desktop app's pane)
  hears from the server the moment the board, your alarms or the task file
  change (`GET /api/changes`, server-sent events), and reads them once for
  a burst of changes.
- **The widget** in Codex and Claude Desktop, and **Antigravity's panel**,
  can't be told, so they keep one `board_changes` call open, which `board
  mcp` answers when something changes. If an app won't hold that call, the
  widget checks every 5 seconds instead.
- **The Claude Code mod** watches the same files itself, every second.

Measured on a real board: under a second in Claude Desktop, Codex and
Antigravity's panel; about a quarter of a second on the board page.
Everything is read again every 30 seconds besides, for what changes no file
(a claim running out).

## Presence

The board frees a claim when its agent stops: Claude Code sends a presence
ping; Codex and plain shell agents are watched through their process
(`lib/holder.mjs`), and every claim has a lease besides. Codex's own hooks
could renew claims on each tool call, but Codex runs a plugin's hooks only
in the desktop app, after the person trusts them, and the process watch
already frees a stopped Codex's claims. So the plugin ships no hooks for
now.

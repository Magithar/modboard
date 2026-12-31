# modBOARD in each app

Every app reaches the board one of two ways:

- **The `board` CLI.** Any agent that can run a shell command can claim,
  note, hand off and finish tasks. This is how agents work from the board,
  everywhere. `docs/AGENT-SETUP.md` sets a project up for it.
- **`board mcp`.** A local MCP server that shows the board. An app that
  draws MCP Apps shows it as a page, live, with Add task, Take it, Put back and Done
  buttons for the person; an app that doesn't gets the same board as text.

Both need the CLI installed: `npm install -g modboard`.

**The quick way: `board setup`.** Run it once in your project. It finds the
apps below that you have and connects each one you say yes to, so you don't
need the per-app steps. Or ask any agent to *"set up the board"*: it shows
you the list and, once you say yes, runs `board setup --yes`. The steps below
are here for doing it by hand, and for what each
app does. After `npm update -g modboard`, run `board setup` again: it updates
each app that still holds the old version.

**After an update, restart each app once.** Apps keep the page they
loaded. Each new version of the page has a new address
(`ui://modboard/board-<hash>.html`), so an app fetches it again when it next
starts, but not while it is still running.

The screenshots of Codex and Antigravity below are from 31 December. Those of
Claude Desktop and the Claude app's Code tab are from late November and early
December, so some names in them are old: **Blocks** is now **Edit**, **Claim**
is **Take it**, **Release** is **Put back**, and To do is **From task.md**.

Nothing is listed as working until it has been tried in that app. "Not yet
tried" means the setup below follows the app's own documentation, and no
more.

| App | How | Board as | Tried |
|---|---|---|---|
| Claude Code | the modBOARD mod (`/plugin install`) | the line above the prompt, and the panel (`/board`) | yes |
| Claude desktop app (Code tab) | the mod, below (`board launch` also opens the page in the app's own browser) | the panel in the Plugin tab; the page in the Widget tab, buttons | yes (2026-11-29) |
| Any browser | **open in browser ›** on the panel in Claude Code, or `board open` in a terminal | the page, live, buttons | yes |
| Codex desktop app | the Codex plugin, below | the page, live, buttons | yes, as the plugin: the page, Claim and Release |
| Codex CLI | the Codex plugin, below | text | yes |
| Claude Desktop | its MCP config, below | the page, live, buttons | yes |
| VS Code (Copilot Chat) | `.vscode/mcp.json`, below | the page, per VS Code's MCP Apps support | not yet |
| Antigravity | the modBOARD panel (`board antigravity`), below | the page beside the chat, buttons | yes (2026-11-26): the board shows, Claim reaches the board |
| Goose | a command-line extension | the page, per Goose's MCP Apps support | not yet (not installed here) |
| OpenClaw | `openclaw mcp add` | unknown | not yet (not installed here) |
| Gemini CLI | — | — | no: it has stopped working for individual Google accounts, which now go to Antigravity |
| Cursor, Aider, Amp, OpenCode, any shell agent | the `board` CLI and `docs/AGENT-SETUP.md` | text, from `board list` | the CLI works anywhere a shell does |

Every app draws the same page. In a side panel it narrows to this: the
task's ID and kind, then its title under them, and the cards in two columns.

Where an app draws it as an MCP App (Codex, Claude Desktop), it starts short:
Needs you and Tasks. **Show the whole board** opens the rest in place, and so
does **Edit**; **Show less** closes it. An app that gives it the full screen
gets the whole board. Its frame is as tall as what it shows, it is light or
dark as the app says it is, unless you pick with the sun and moon button, and
in a narrow chat its cards are one column. The page in a browser and
Antigravity's side panel always show the whole board.

In a chat, as it opens:

<img src="page-chat.png" width="480" alt="The board as it opens in a chat: Needs you with one task stopped partway, with what to tell your agent and Copy; Tasks with Add task beside its title, two in progress, yours with Done and Put back, one unfinished with its handoff and Take it, one ready with Take it and Remove, and Done folded; then the button Show the whole board"/>

In a side panel:

<img src="page-panel.png" width="340" alt="The page at side-panel width: Needs you with two tasks stopped partway, the first with what to tell your agent and Copy; Tasks with Add task beside its title, four in progress, yours with Done and Put back, two unfinished handoffs, and Ready with one task opened to Take it and Remove; then Timer and Weather side by side, then From task.md with a + beside each item"/>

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

![Codex with the chat on the left, where "show the board" opened modBOARD, and the board in the side panel on the right: Clock, Limits with Codex's own usage, Agents, Tasks with two ready, one of them open with its Take it button, Context, and Project with the branch, git changes, CI, pull requests and tests](host-codex.png)

**Edit** (top right of the board) picks what shows, for every app at once.
A block of your own, such as
[Access](REFERENCE.md#access-what-your-agents-may-do-without-asking), is
listed there too, once you've added it at a terminal (Access also needs
[allowctl](https://github.com/Magithar/allowctl) installed):

<img src="host-codex-blocks.png" alt="The Edit sheet in Codex, on Blocks: Agents and From task.md under Work; Branch, Git Changes, CI, Pull Requests and Tests under Project; Limits and Context under Agents; Clock, Timer and Weather under Time; Access under Yours; Weather and Access are off; Done at the top"/>

What we learned installing it (Codex 0.172), which is why the plugin is the
way it is:

- A plugin's local server starts in the session's project folder, so
  `board mcp` finds that project's board with nothing to configure.
- `${PLUGIN_ROOT}` is not expanded in the server's command, and a symlink in
  the plugin is not copied on install. So the server is the installed
  `board` command, and the skill is a real copy (`test/codex-plugin.test.mjs`
  keeps it equal to `skills/modboard`).
- The page's buttons go through `board_act`, which Codex keeps from the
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

![Claude Desktop with a chat on the left, where "show board" opened modBOARD, and the page in the side panel on the right: Tasks with two waiting and 21 completed, Project with the branch, git changes, CI, pull requests and tests, then Limits and Context](host-claude-desktop.png)

![The Blocks sheet in Claude Desktop: To do under Work; Clock, Timer and Weather under Time; Branch, Git Changes, CI, Pull Requests and Tests under Project; Limits, Context and Live under Agents; Cancel and Save](host-claude-desktop-blocks.png)

![Further down the page: Limits, Context, and the project's To do list with its priorities and kinds](host-claude-desktop-todo.png)

## Claude desktop app (Code tab)

The Code tab loads the same plugins as Claude Code, so the mod (`board setup`,
or `/plugin install`) is all it needs. It shows the board two ways, in the
side panel beside the session:

- **The panel**, in the **Plugin** tab: type `/board`, or ask "show the board".
  The line sits above the prompt there too.
- **The page**, in the **Widget** tab: ask "show the board page", and it
  opens, with the same Blocks and buttons as everywhere else.

![The line above the prompt in the Code tab, with no panel open: 2 waiting, the model and effort, and blocks and modBOARD at the right end](host-claude-code-tab-modbar.png)

Press **modBOARD** on it to open the panel:

![The panel in the Code tab's Plugin tab, beside a session: Tasks, Limits with the 5-hour and weekly bars and context, To do, Timer, Project with the branch, changes, CI, pull requests and tests, and the pixel clock with the weather](host-claude-code-tab-modpanel.png)

Press **edit** on the line to choose what the panel shows:

![The panel's Blocks list in the Code tab, opened from blocks on the line: Tasks, Todo, Pixel-clock and Timer ticked, Agents not; under Project, Branch, Changes, Ci, Prs and Tests; under Limits, Usage and Compact; each with its description in one column](host-claude-code-tab-modpanel-blocks.png)

![The board in the Code tab's Widget tab: the session on the left, where "show board" opened it, and the page on the right: Tasks, Project, Limits and Context](host-claude-code-tab.png)

![The Blocks sheet on the page, in the Code tab](host-claude-code-tab-blocks.png)

![Further down the page: Limits and the project's To do list](host-claude-code-tab-todo.png)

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

![Antigravity with a conversation on the left and the modBOARD panel on the right: Clock, Limits with Antigravity's own usage, Agents, Tasks with two ready, one of them open with its Take it button, Context, and Project with the branch, git changes, CI, pull requests and tests](host-antigravity.png)

![The Edit sheet in Antigravity's panel, on Blocks: Agents and From task.md under Work; Branch, Git Changes, CI, Pull Requests and Tests under Project; Limits and Context under Agents; Clock, Timer and Weather under Time; Access under Yours; Weather and Access are off; Done at the top](host-antigravity-blocks.png)

![Further down the panel: Agents, Context, Project, and From task.md with its 11 open items, their priorities and kinds, and a + beside each to add it to the board](host-antigravity-todo.png)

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

The buttons go through tools that act for the person: `board_act` (Add task, + on a task.md item, Undo, Take it,
Put back, Remove, Done), `board_blocks` (the Blocks list), `board_size` (a card's
width), `board_look`, `board_weather`,
`board_alarms` (the Clock and Timer blocks) and `board_changes` (staying in
step, below). MCP Apps marks them for the page only, but not every app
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

- **The board** in the browser (`board serve`, and the Claude desktop app's own browser)
  hears from the server the moment the board, your alarms or the task file
  change (`GET /api/changes`, server-sent events), and reads them once for
  a burst of changes.
- **The board** in Codex and Claude Desktop, and in **Antigravity's panel**,
  can't be told, so they keep one `board_changes` call open, which `board
  mcp` answers when something changes. If an app won't hold that call, the
  page checks every 5 seconds instead.
- **The Claude Code mod** (the line and the panel) watches the same files itself, every second.

Measured on a real board: under a second in Claude Desktop, Codex and
Antigravity's panel; about a quarter of a second on the board in the browser.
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

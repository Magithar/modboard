<h1 align="center">
  <img src="docs/logo.png" alt="modBOARD" width="460"/>
</h1>

<p align="center">
  <a href="https://github.com/Magithar/modboard/actions/workflows/ci.yml"><img src="https://github.com/Magithar/modboard/actions/workflows/ci.yml/badge.svg" alt="CI"/></a>
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License"/>
  <img src="https://img.shields.io/github/v/release/Magithar/modboard?include_prereleases&label=release" alt="Release"/>
  <a href="https://www.npmjs.com/package/modboard"><img src="https://img.shields.io/npm/dt/modboard" alt="npm downloads"/></a>
  <img src="https://img.shields.io/badge/Claude_Code-2.1.295%2B-d97757.svg" alt="Claude Code 2.1.295 or newer"/>
</p>

<p align="center">
  <b>One board for every agent and every person. You decide what's on it.</b><br/>
  Works with Claude Code, Codex, Claude Desktop, Antigravity, OpenCode and anything with a shell.
</p>

<p align="center">
  <a href="#why-modboard">Why</a> ·
  <a href="#see-it-in-action">Demo</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#in-every-app">In every app</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#everyday-use">Everyday use</a> ·
  <a href="#settings">Settings</a> ·
  <a href="docs/TUTORIAL.md">Tutorial</a>
</p>

<br/>

## Why modBOARD

You run several coding agents at once. Then:

- **two of them pick the same bug**, and you find out when their changes collide;
- **one crashes halfway**, and what it knew is gone with it;
- **you switch agents**, and explain the whole thing again;
- **to see where things stand**, you check CI, pull requests, your to-do list
  and every agent's chat.

modBOARD is **one board in your repo** that every agent and every person
shares. An agent claims a task before it starts, so no two do the same job.
One that stops partway leaves a note on where it stopped, and the next picks
it up there. And you see the whole board live, in whichever app you work in.

| | |
|---|---|
| **One claim wins** | Two agents never end up on the same task. |
| **Crashed work comes back** | A task held by an agent that died returns to the board on its own. |
| **Handoffs keep context** | The next agent reads where the work is, what's left, and the last check that passed. |
| **Done means verified** | Nothing is marked done without saying how it was checked. |
| **Any agent, any app** | Claude Code, Codex, Claude Desktop, Antigravity, and through the `board` CLI, anything with a shell: OpenCode, Cursor, a script, you. |
| **Every app in sync** | Claim a task in Codex and it shows in Claude Code, Claude Desktop, Antigravity and your browser at once. No refresh, no copying. |
| **You decide what's on it** | Tasks, your task.md, CI, the git branch, usage, or any command's output. |

---

## See it in action

![Three real Claude Code sessions share modBOARD, with captions explaining a claim, a duplicate claim being refused, a saved handoff and all three tasks completing](docs/board-live.gif)

A 32-second live recording of three Claude Code sessions, with captions explaining the action:

1. **Claim before work.** `claude 2` claims T-001. `claude 3` is refused and takes T-002 instead.
2. **Hand off with context.** `claude 2` releases the unfinished README with a note on what remains. `claude 3` reads it and continues.
3. **Follow the shared board.** `claude 1` watches `/board` update as work moves between agents, ending at `Done · 3`.

The original committed GIF plays at its original speed. Short captions and a subtle highlight explain each step while all three sessions stay visible. [Read the timed script or rebuild the GIF](docs/demo/SCRIPT.md).

---

## Get started

You need **Node 18 or newer** on macOS or Linux (Windows works, with [a few
limits](#faq)). For the Claude Code mod, Claude Code **2.1.295 or newer**.

**1. Install**

```bash
npm install -g modboard
```

**2. Connect your apps.** In your project's folder:

```bash
board setup
```

It finds Claude Code, Codex, Claude Desktop and Antigravity on your machine,
says what it would change in each, and connects the ones you say yes to. Then
restart those apps; it tells you how.

The board lives in a `.modboard/` folder in your project. Keep it out of
git:

```bash
echo .modboard/ >> .gitignore
```

**3. Add a task.** Or ask your agent to add some.

```bash
board add "Add a login page" --accept "signing in works"
```

**4. See the board.** Pick how much you want ([which to use](#in-every-app)):

| | How to open it |
|---|---|
| **CLI** | `board list` in any terminal |
| **Plugin**, in Claude Code | **modBar** shows above the prompt after a restart.<br/>For **modPanel**: press **modBOARD**, type `/board`, or ask *"open modPanel"* |
| **Widget** | Ask any connected app *"show the board"* |

**5. Put your agents to work.** Tell each one: *"take the next task on the
board and do it"*. It claims a task, notes its progress, and marks it done
with how it checked it, or hands it off with a note if it stops partway.
Start a second agent the same way: it takes a different task.

The [tutorial](docs/TUTORIAL.md) walks you through two agents sharing one
board, in about fifteen minutes.

> [!IMPORTANT]
> **Early access.** The Claude Code mod uses Claude Code's function-hooks API,
> which can change between releases. It needs Claude Code **2.1.295 or
> newer**. The `board` CLI has no such dependency.

<details>
<summary><b>What <code>board setup</code> changes in each app</b></summary>

<br/>

| App | What `board setup` does |
|---|---|
| **Claude Code** (and the Claude desktop app's Code tab) | installs the modBOARD mod: the line above the prompt, `/board`, and the board beside the chat |
| **Codex** | adds the modBOARD plugin: the live board, and the skill to work from it |
| **Claude Desktop** | adds the board to its settings, backing them up first |
| **Antigravity** | installs the modBOARD side panel |

- `board setup --dry-run` shows what it would change, and changes nothing.
- In chat, ask any agent to *"set up the board"*: it shows you that list,
  and once you say yes, runs `board setup --yes`.
- Running it again is safe: what is set up already is left alone.
- The folder you run it in is the default board, for apps that don't know
  your project.
- [docs/HOSTS.md](docs/HOSTS.md) covers each app by hand, and says which
  have been tried.

**To update later:** `npm update -g modboard`, then `board setup`. It updates
each app still holding the old version (`update the mod (0.14.0 → 0.15.0)`).

</details>

<details>
<summary><b>Other agents: OpenCode, Cursor, Aider, a shell script</b></summary>

<br/>

They use the `board` CLI directly. Give each session a name
(`export BOARD_AGENT=opencode`) and put the protocol in its instructions
(`AGENTS.md`):

> Claim a task before working on it. Note progress. Record checks that pass
> (`board check`). If you stop without finishing, release it with a handoff.
> Never touch a task another agent holds.

**Or let an agent set it up.** Tell any coding agent: *Read
https://github.com/Magithar/modboard/blob/main/docs/AGENT-SETUP.md and set up
modBOARD here.* Agents that load skills can also learn the protocol with
`npx skills add Magithar/modboard`.

Claude Code and Codex sessions are named for you as they join (`claude 1`,
`codex 1`). To pick a name yourself, start the session with
`BOARD_AGENT=frontend`.

</details>

<details>
<summary><b>Other ways to install</b></summary>

<br/>

From source: clone `https://github.com/Magithar/modboard.git` and run
`npm link` inside it. For one project only: `npm install --save-dev modboard`
there, then `npx board …`.

</details>

---

## In every app

The same live board wherever you work, and every app in sync: a claim, a
note or a finished task in one shows in all the others the moment it happens. The blocks you turn on and the
cards you resize follow within half a minute. Each app has its own notes in
[docs/HOSTS.md](docs/HOSTS.md).

Pick how much you want to see. All three show the same board, so you can mix
them: an agent in a shell and you in the widget see each other's claims.

| You want | Use | What you get | Setup |
|---|---|---|---|
| **The least** | **CLI** | The `board` commands in any terminal, for any agent or script | `npm install -g modboard` |
| **A light touch**, in Claude Code | **Plugin** | **modBar**, one line above the prompt, and **modPanel**, the whole board as a list beside your work | `board setup`, yes to Claude Code |
| **The full view** | **Widget** | **The Board**, a page with cards and Claim, Note and Release buttons, beside the chat | `board setup`, yes to Codex, Claude Desktop or Antigravity; or `board serve --open` in a browser |

### The least: the `board` CLI

Under every app is one command that any agent or person can run, wherever
there's a shell: Cursor, Aider, OpenCode, a script, or you.

```console
$ board list
◐ T-001  Add a login page  [kind=feature]  claude 1
○ T-003  Write the README  [kind=docs]

$ board claim T-003
claimed T-003  Write the README
it's yours until 12:20 AM; a note or heartbeat renews it

$ board done T-003 --note "README covers install and usage"
```

A claim made here shows in the plugin and the widget at once. [Everyday use](#everyday-use)
has every command.

### A light touch: the plugin (modBar and modPanel)

In Claude Code, in a terminal or the desktop app's Code tab, **modBar** sits
one line above the prompt. Its **modBOARD** button (or `/board`, or asking
"open modPanel") opens **modPanel** beside your work, and **blocks** chooses
what it shows. Click a picture to see it full size.

<table>
  <tr>
    <td width="33%"><img src="docs/host-claude-code-tab-modbar.png" alt="modBar above the prompt in the Code tab, with no panel open: 2 waiting, the model and effort, and blocks and modBOARD at the right end"/></td>
    <td width="33%"><img src="docs/host-claude-code-tab-modpanel.png" alt="modPanel in the Claude desktop app's Code tab, in the Plugin tab beside a session: Tasks, Limits with the 5-hour and weekly bars and context, To do, Timer, Project with the branch, changes, CI, pull requests and tests, and the pixel clock with the weather"/></td>
    <td width="33%"><img src="docs/host-claude-code-tab-modpanel-blocks.png" alt="modPanel's Blocks list in the Code tab, opened from blocks on modBar: Tasks, Todo, Pixel-clock and Timer ticked, Agents not; under Project, Branch, Changes, Ci, Prs and Tests; under Limits, Usage and Compact; each with its description in one column"/></td>
  </tr>
  <tr>
    <td align="center"><b>modBar</b>: above the prompt</td>
    <td align="center"><b>modPanel</b>: the board beside your work</td>
    <td align="center"><b>blocks</b>: choose what it shows</td>
  </tr>
</table>

In a terminal they look the same: see [modBar](#modbar) and [modPanel](#modpanel).

### The full view: the widget (the Board)

Ask "show board" and the **Board**, the web page with cards and Claim, Note
and Release buttons, opens in the app's side panel.

<table>
  <tr>
    <td width="50%"><img src="docs/host-codex.png" alt="The Board in Codex: the chat on the left, where &quot;show board&quot; opened it in the side panel, with Tasks, Clock and the project's branch, changes and CI"/></td>
    <td width="50%"><img src="docs/host-claude-desktop.png" alt="The Board in Claude Desktop, beside a chat: Tasks, the project's branch, changes and CI, Limits and Context"/></td>
  </tr>
  <tr>
    <td align="center">Codex</td>
    <td align="center">Claude Desktop · chat</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/host-antigravity.png" alt="The Board in Antigravity's side panel, beside a conversation: Tasks, Clock and the project's branch, changes and CI"/></td>
    <td width="50%"><img src="docs/host-claude-code-tab.png" alt="The Board in the Claude desktop app's Code tab, in the Widget tab beside a session: Tasks, the project's branch, changes and CI, Limits and Context"/></td>
  </tr>
  <tr>
    <td align="center">Antigravity</td>
    <td align="center">Claude desktop app · Code tab (Widget tab)</td>
  </tr>
</table>

In any browser, `board serve --open` opens the same page, on this machine only.

---

## FAQ

**Does my code or data leave my machine?**
No. The board is a few files in `.modboard/` in your project, and the `board`
command and the apps read them there. Nothing is uploaded, and there's no
account or server. The only network calls are from blocks you turn on: the
weather (Open-Meteo, only once you give it a place; finding where you are
asks `ipapi.co`), and CI and pull requests, through your own `gh`. `board blocks network off` stops them all.

**Is it free?**
Yes. modBOARD is MIT-licensed, with no paid tier.

**I ran `board setup`, but the board doesn't show.**
Restart the app: apps load their plugins when they start. Then ask
*"show the board"*. `board setup --dry-run` shows what's connected, and
[docs/HOSTS.md](docs/HOSTS.md) has each app's own steps.

**Do my agents need to be told about the board?**
Claude Code and Codex learn it from modBOARD's skill, so asking them to take
a task from the board is enough. Other agents need the protocol in their
instructions: see *Other agents* under [Get started](#get-started).

**Should I commit `.modboard/`?**
No, add it to `.gitignore`. Every worktree of the repo shares the one board
anyway.

**Does it work on Windows?**
The board and the CLI do. Windows has no `ps`, so when a CLI agent (Codex,
a script) crashes, its claim waits out its lease (15 minutes) instead of
returning on the next read. A Claude Code session's claims still come back
3 minutes after it stops.

**How do I remove it?**

```bash
claude plugin uninstall modboard@modboard   # Claude Code and the Code tab
codex plugin remove modboard@modboard       # Codex
npm uninstall -g modboard                   # the board command
```

In Claude Desktop, delete the `modboard` entry under `mcpServers` in its
settings (`board setup` kept a backup of the file before). In Antigravity,
turn modboard off under **Customizations → Installed** and delete
`~/.gemini/config/plugins/modboard`. Your board stays in `.modboard/` until
you delete it.

---

## Everyday use

```bash
board list                                # ○ todo  ◐ claimed  ● done
board show T-001                          # description, notes, handoffs
board claim T-001                         # exit 6 if another agent holds it
board claim --next                        # the next ready task, picked and claimed in one step
board note T-001 "what changed"           # also renews your claim
board check T-001 "npm test"              # runs it; records it only if it passes
board release T-001 --handoff "done X; left Y; see Z"
board done T-001 --note "ran X, saw Y"    # required: how you checked it
board add "title" --desc "..." --accept "how to tell it is done"
board add "Ship release" --ring           # ring the alarm when it's done
```

**Running several agents at once.** Give each the same loop: `board claim
--next`, work, `board done`. They never get the same task. Tasks can wait on
others, carry labels, and ask for a review:

```bash
board add "Ship" --after T-001,T-002      # can't be claimed until both are done
board add "Fix login" --label kind=bug    # key=value, or a plain word
board claim --next --label kind=bug       # only tasks with that label
board claim --next --wait 10m             # wait for one to come ready
board claim T-001 --lease 1h              # long work: hold it an hour between renewals
board done T-001 --note "..." --review    # also adds a review task, never handed back to you
board tail                                # follow the board as it changes; --json for scripts
```

In modPanel and on the Board, a kind shows by its value alone, in a
column after the ID:
`feature` in soft blue, `bug` in soft red, `review` in soft violet, any other
kind in grey.
The column is only there in a group where some task has a kind. Other labels
follow the title, in grey.
`board list` and the tools keep the full `kind=bug`, since agents filter by it.

`board tail` prints one line an event (`14:05  claude 1  claimed T-004`) until
you stop it. Pipe it into your own script to post to a chat or start an agent
when something happens; the board itself never does.

Each command answers in a line or two (`claimed T-001 … it's yours until
14:05`). Add `--json` for the data instead.

A handoff and a check record the worktree, branch and commit they were made
in, whether anything was uncommitted, and the files the work changed, so the
next agent knows where the work is and what last passed there. `board who
<file>` reads those back: which agents changed a file, and on which task. `board check --passed` records a check you
already ran yourself, without running it again.

<details>
<summary><b>More commands, exit codes and the Claude Code tools</b></summary>

<br/>

```bash
board heartbeat                           # renew all your claims; --lease 1h changes their length
board list --ready                        # only what can be claimed now; --label to filter
board release-all                         # free everything you hold
board whoami                              # the name the board gave you
board agents                              # who is live
board view                                # every task and live agent, as JSON (done tasks with their last note)
board blocks                              # the ready-made blocks you turned on, with their lines now
board blocks on ci                        # turn one on (off to turn it off); --all lists them all
board block add ./my-block.mjs            # install your own storage block (asks you first); list, remove
board run T-001 -- npm test               # run any command, keeping your claim alive however long it takes
board doctor                              # check the ledger against the state
board --version                           # which modboard this is
board taskfile                            # the project's task.md, read only
board ring T-001                          # ring the alarm when it's done; --off takes it back
board who src/login.tsx                   # which agents changed a file, on which task
```

| Exit code | Meaning |
|---|---|
| 2 | usage, or a flag the command doesn't take (the error names the ones it does) |
| 3 | board busy |
| 4 | no such task |
| 5 | not yours |
| 6 | held by another agent |
| 7 | name in use |
| 8 | the check failed; nothing was recorded |
| 9 | the task waits on another that isn't done |
| 10 | `claim --next`: nothing ready to claim |
| 11 | it reviews work you finished; someone else reviews it |
| 12 | the board names a storage block that isn't installed, or names one by path |

Text that starts with dashes goes after `--` (`board note T-001 -- "--force was needed"`)
or as `--note=--dry-run was clean`.

**Claude Code** gets these tools: `board_list`, `board_show`, `board_add`,
`board_claim`, `board_note`, `board_check`, `board_who`, `board_release`, `board_done`,
`board_alarm`, `board_alarm_off`, `board_timer` and `board_location`. Any tool call renews the session's claims.
`board_claim` with no id takes the next ready task; `board_add` takes `after`
and `labels`, and `board_done` takes `review`.

The CLI and the tools use the board's precise terms (claim, release, handoff,
lease), because agents act on them. The display uses plain words, so you can
read it without learning those terms.

</details>

---

## The Board, modBar and modPanel

Outside Claude Code, the board is a page, **the Board**: in your browser
(below), and live beside the chat in the other apps
([In every app](#in-every-app)).

Claude Code shows it in two places that work together: **modBar**, one line
above the prompt, and **modPanel**, which `/board` or modBar's **modBOARD**
button opens. Both are lists of blocks you choose in [Settings](#settings).
With the default blocks, they show only what needs you, and everything else
waits until you ask.

### The Board

```bash
board serve --open
```

The board in your own browser, updated the moment it changes: who's on what,
the blocks you turned on, and Claim, Note and Release buttons that act for
you (`BOARD_AGENT`, else `human`). It's the same page the apps draw.

![The Board: Tasks with three in progress and two unfinished handoffs, each with where, path and files, and the first with the check that passed; Clock, Weather, the To do list with its priority and kind filters, and the Timer](docs/page-wide.png)

- **This machine only.** It listens on `127.0.0.1`, and refuses a request
  whose Host isn't this machine.
- **Only its own page can press the buttons.** Each run makes a secret token
  that only the page it serves carries; a request without it, from another
  site, or not JSON is refused. Every press is then checked like any other
  claim, note or release.
- **Blocks** (top right) lists every block: tick what shows. To move a
  block, drag it on the board itself; to make one wider or narrower, drag
  its right edge (double-click the edge for its usual width). Saving changes
  your settings, so every app shows the same. It's the same on the Board in Codex, Claude Desktop
  and Antigravity. It can switch your own blocks on or off, never add one.
- **☀ / ☾** (top right) switches light and dark, and remembers it. In
  Antigravity's panel the board follows Antigravity's own theme instead.
- **If the board can't be reached**, an orange **Offline** sign appears by
  the logo, with what went wrong, when it last updated and a **Retry now**
  button. It keeps retrying by itself.
- `--port 4477` picks the port, `--dir <project>` the project, and
  `--read-only` turns the buttons off. Ctrl-C stops it.

Pressing **Blocks** opens the list of every block, grouped as the board
groups them. Tick what you want, then **Save**: it shows at once here, and in
every other app within half a minute.

<img src="docs/page-blocks.png" width="720" alt="The Blocks sheet over the Board: To do under Work; Clock and Weather ticked, Timer not, under Time; Branch and CI ticked under Project, with Git Changes, Pull Requests and Tests not; Limits ticked under Agents, Context and Live not; Cancel and Save"/>

### modBar

One line above the prompt in Claude Code, while there's work on the board:

<p align="center">
  <img width="720" src="docs/band.png" alt="modBar, the line above the prompt: 2 waiting · 1 active in green, T-005 in a yellow box, Sonnet 5.5, low, and at the right end blocks in orange and modBOARD in green, beside Claude Code's [-]"/>
  <br/><em>modBar in Claude Code in a terminal. In the desktop app's Code tab it looks like <a href="#a-light-touch-the-plugin-modbar-and-modpanel">this</a>.</em>
</p>

| Part | What it means | Click it to |
|---|---|---|
| `2 waiting · 1 active` | tasks not started, and tasks being worked on (in green) | |
| `T-005` in a yellow box | someone stopped it partway and left a handoff; up to three boxes, then `+N` | open modPanel at Unfinished; click again to fold it |
| `Sonnet 5.5` · `low` | the model and effort | switch to the next one |
| `blocks` | in orange: what the board shows | open modPanel at the list of blocks; click again to close it |
| `modBOARD` | the board | open or close modPanel |

With nothing waiting or in progress, the line disappears. It never wraps: in a
narrow window the last parts drop off first.

**Don't want modBar?** Empty the `band` setting (*Band blocks* in the mod's
settings), or hide it for now with Claude Code's own `[-]`. `/board` still
opens modPanel.

<details>
<summary><b>How modBar fits a narrow window</b></summary>

<br/>

```
 75 cols   2 waiting · 1 active   [T-005]   Sonnet 5.5   low   blocks   modBOARD
 66 cols   2 waiting · 1 active   [T-005]   blocks   modBOARD
 60 cols   2 waiting · 1 active   [T-005]   blocks   modBOARD
 48 cols   2 waiting · 1 active   [T-005]   modBOARD
 36 cols   2 waiting · 1 active   [T-005]
 20 cols   [T-005]
```

The model and effort go first, since Claude Code shows them in its own
header; `blocks` and `modBOARD` stay until only the board's own parts are
left. The boxes outlast the counts, because they're the one thing that needs you. A
claim gone idle stays off the line, since its lease frees it on its own;
modPanel marks it `idle`. The line stays clear of Claude Code's own `[-]` at its
right end.

</details>

### modPanel

`/board` opens it, or **modBOARD** on modBar. In the Claude desktop app's
Code tab it's the side pane's **Plugin** tab.

<p align="center">
  <img width="640" src="docs/pane-board.png" alt="modPanel as it opens: modBOARD · claude 1, then the ▾ Tasks heading with 3 in progress in green · 10 waiting · 6 done, its groups indented under it; In progress with each task's kind (feature in soft blue, review in soft violet) and an idle codex 1 row in yellow; Unfinished with ▾ Ghost task: settings screen in bold, open to its handoff points and where, path, files and check, and ▸ Fix login redirect, a bug, folded; Not started and Done folded, To do, and the Limits bars"/>
  <br/><em>modPanel in Claude Code in a terminal, as it opens. In the desktop app's Code tab it looks like <a href="#a-light-touch-the-plugin-modbar-and-modpanel">this</a>.</em>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/pane-done.png" alt="Done opened, listing each task's kind and who finished it, and To do opened at P0, showing the task file's most urgent items"/></td>
    <td width="50%"><img src="docs/pane-all.png" alt="Not started opened, each task with its kind, To do turned to all with each item's priority, and Limits folded to its figures"/></td>
  </tr>
  <tr>
    <td align="center">Done and To do opened</td>
    <td align="center">Not started, every priority, Limits folded</td>
  </tr>
</table>

| Section | What it shows |
|---|---|
| **Tasks** | the heading over every task group, with the board's totals beside it (`3 in progress · 5 waiting · 21 done`). Click it to fold all the groups away; the totals stay |
| **In progress** | who is on what. `codex 1 · idle` in yellow: no note or heartbeat for most of its claim's time |
| **Unfinished** | work stopped partway: the handoff as points, then `where` (branch and commit), `path` (the worktree; press it to put a `cd` to it on the clipboard), `files` (what the work changed) and `check` (the last check that passed). Press the task's title to fold these away and again to bring them back |
| **Not started** | everything waiting |
| **Done** | what's finished, and who finished it |
| **To do** | what's left in [your task.md](#your-taskmd) |
| **Limits** | the context window (with a `compact` button) and the 5-hour and weekly limits |
| **Project** | the ready-made blocks you turned on and your own command blocks. Not shown until you tick one |

- **Every heading is a button.** Click to open or close it. In progress and
  Unfinished start open, because they need you.
- **Bold means it opens**: the headings, and the title of a task with a
  handoff (`▾ Add password reset`), which shows or hides it. Other titles
  are plain.
- **Colour only when something needs you**: yellow for unfinished or idle work
  and for a limit past 70%; red for a limit past 90%. The one exception is a
  task's kind, in soft blue, red or violet, quieter than the yellow.
- If the board stops answering, a red `board not updating: …` line says so at
  the top until it answers again. If the session's project folder was
  deleted, it says that instead.

### Your task.md

If your project has a `task.md`, `tasks.md` or `todo.md` (upper or lower case) at its
root or in `docs/`, modPanel shows what's left in it under **To do**.

<table>
  <tr>
    <td valign="top"><img src="docs/taskfile-p0.png" alt="To do open at P0, with the all tags button beside it: the three P0 items, each with its priority and its kind (bug in red, feature in blue, chore in grey), and from TASKS.md under the list" width="380"/></td>
    <td valign="top"><img src="docs/taskfile-all.png" alt="To do turned to all: each open item with its priority and kind, P0 first, then P1, P2, and items without a priority marked with a dash" width="380"/></td>
  </tr>
  <tr>
    <td align="center"><code>P0</code>: the most urgent tier</td>
    <td align="center"><code>all</code>: every item, by priority</td>
  </tr>
</table>

- **Click `To do`** to open it. Each click reads the file again.
- **Click the priority** (`P0`) to step through the tiers the file has, then
  `all`, then round again.
- **Priorities** are read from a heading (`## P0 — launch`, `## Sync (P1)`),
  an item (`- [ ] P2 Benchmarks`, which wins over its heading), or a table with
  a Priority column.
- **Kinds** come from a tag at the end of an item (`- [ ] Login loops #bug`)
  or a Kind column in a table, and show in a column before the item. In
  modPanel, the button beside the priority (`all tags`) turns through the kinds
  to show one. On the Board, a pill for each kind filters the list, and
  priority is a control you click, drag or swipe across.
- **Only what's left shows.** Checked-off items, struck-through items
  (`~~old~~`) and done table rows stay out of the list.
- **It's read-only.** The board never writes the file, and its items can't be
  claimed. To work one through the board, `board add` it.

<details>
<summary><b>More on how the list is built</b></summary>

<br/>

- Within a priority, the file's own order is kept. Items with no priority come
  last under `all`, marked with a dash. A tier the file doesn't have is
  skipped.
- Without any priorities, the list keeps the file's order under its headings,
  and there's no priority button.
- A table row counts as done when its Status says done, complete or ✅.
- Once a file checks anything off, its plain bullets count as notes, not
  tasks.
- `board taskfile` prints the whole list; `--json` gives it as data.

</details>

---

## Settings

Open the plugin's settings with `/config`.

### What shows where

modBar and modPanel are each a list of display blocks, in order:

```
band: summary,model,effort,board        (the default)
pane: work,todo,compact,usage           (the default)
```

| Block | modBar | modPanel | Shows |
|---|:-:|:-:|---|
| `summary` | ✓ | | what's waiting and active, and the unfinished boxes |
| `board` | ✓ | | the `blocks` and `modBOARD` buttons |
| `work` | | ✓ | who's doing what, under a `▾ Tasks` heading that folds like Limits and keeps the Board's totals beside it (in progress, waiting, done): In progress, Unfinished, Not started and Done. Listed as **Tasks** on the Blocks and Order tabs |
| `todo` | | ✓ | your task.md under To do |
| `project` | | ✓ | where the project stands, under a Project heading: the ready-made blocks you turned on and your command blocks, each with its age, or `not updating` when its command keeps failing (`checks` still works as its old name) |
| `compact` | ✓ | ✓ | the context window as a bar, and a button that compacts the conversation |
| `usage` | ✓ | ✓ | the 5-hour limit as a bar (on modBar, only once it passes 50%) |
| `model` | ✓ | ✓ | the model; click to switch |
| `effort` | ✓ | ✓ | the effort level; click to step through |
| `clock` | ✓ | ✓ | the time |
| `pixel-clock` | ✓ | ✓ | the time in large pixel digits, the weather beside it, and the alarm |
| `timer` | ✓ | ✓ | the timer every board shares: `⏱ 14:52` on modBar; on modPanel, its length and start, stop or clear |
| `weather` | ✓ | | the temperature and conditions: `☀ 18°` |
| `context` | ✓ | ✓ | context fill and the session's cost, as text |
| `agents` | | ✓ | who is live on the board |

`work` and `todo` were called `tasks` and `taskfile` before 0.6.3; the old
names still work.

Or click **blocks** on modBar: modPanel turns to a list of the blocks it
can show. On **Blocks**, a click ticks one on or off; below them sit the
groups, `▶ Project` and `▶ Limits`, which a click opens or folds. On **Order**, the
ticked blocks are numbered in the board's order, and **▲** and **▼** move one
a place (grey where there's no room to move). Each click is saved as it's
made; at the right of the tabs, in yellow, is what changed:
`saved · added agents · order changed`. `modBOARD` on modBar shows the
board. The choice is kept between sessions, until `pane` is changed in
`/config`.

<table>
  <tr>
    <td width="50%"><img src="docs/blocks-list.png" alt="The Blocks tab: Tasks, Todo and Pixel-clock ticked in orange, Agents unticked in grey; below them the Project group open, Branch, Changes and Ci ticked, Prs and Tests not, and the Limits group folded; saved · added pixel-clock in yellow at the right of the tabs"/></td>
    <td width="50%"><img src="docs/blocks-order.png" alt="The Order tab: the ticked blocks numbered 1 to 5, Pixel-clock, Tasks, Todo, Project and Limits, Pixel-clock just moved to the top and lit in orange, each row with ▲ and ▼, the first row's ▲ and the last row's ▼ in grey, and saved · order changed in yellow"/></td>
  </tr>
  <tr>
    <td align="center">Blocks: tick what the board shows</td>
    <td align="center">Order: move a block with ▲ ▼</td>
  </tr>
</table>

In a narrow window, modBar's last blocks drop first, so put what matters
most first. To show something not in this list, [make your own
block](#make-your-own-block).

### Pixel clock, weather and alarm

Tick `pixel-clock` on the list of blocks, or name it in `pane`. It sits under
a `▾ Clock` heading, which folds to one line (`▸ Clock · 13:46 · ☀ 31° · ⏰ 14:00`).

<img src="docs/pane-clock.png" width="604" alt="modPanel with the pixel clock on top under a Clock heading: 09:41 in large orange digits, and beside it ☁ 24° Bengaluru, partly cloudy · H 27°, and the next alarm, ⏰ 18:00 · check the deploy; below a rule, modBOARD · claude 1, Tasks with 1 in progress · 2 waiting · 6 done, and the groups"/>

Ringing, the digits turn yellow and the alarm's line says why, with **stop**
beside it:

<img src="docs/clock-ringing.png" width="604" alt="The clock ringing: 14:02 in yellow digits, and ⏰ T-004 done · Ship release in bold yellow with stop in green beside it"/>

On modBar it shows the time plainly, and the next alarm: `09:41  ⏰ 07:30`.

| Setting | Default | What it is |
|---|---|---|
| `location` | empty | a city (`Bengaluru`) or `latitude,longitude` for the weather; empty, modboard asks |
| `units` | `celsius` | `celsius` or `fahrenheit` |
| `alarm` | empty | times to ring at, comma-separated: `07:30, 6:45pm` |

- **Where you are**: tick `pixel-clock`, and modboard asks
  once: *Use my location (from my IP)*, *Not now*, or type your city under
  **Other**. Esc or *Not now* means no weather, and it doesn't ask again; the
  clock says `weather: /board location` instead. Later, type
  `/board location`, or ask Claude to add a location for the weather (it calls
  `board_location`), and it asks again. Your answer is kept between sessions;
  `location` in `/config`, when set, wins over it. *Use my location* sends
  your IP to [ipapi.co](https://ipapi.co) once, for its city, and keeps that.
- **Weather** comes from [Open-Meteo](https://open-meteo.com), which needs no
  key, through Claude Code's own fetch, so it follows your organization's
  network policy. Nothing is sent until there's a location, and only that
  location is sent. It's read every 20 minutes; offline, the last reading
  stays and says how old it is.
- **The alarm** rings at its minute: a toast, a notification, a chime for up
  to a minute, and the clock turns yellow with a **stop** button. It sounds
  in the chat you have selected (or last typed in); the others show it, and
  **stop** in any one stops it in all. From the prompt: `/board alarm 7:30`
  rings once at the next 7:30, `/board alarm 7:30 daily` (or `weekdays`,
  `mon-fri`) repeats, `/board alarm` lists them,
  `/board alarm off 7:30` removes one and `/board alarm off` clears all. Those
  are kept between sessions, until `alarm` is changed in `/config`. It rings
  only while a session is open.
- **When something important is done.** Add a task with `--ring`
  (`board add "Ship release" --ring`, or `board ring T-004` later): when it
  turns done, whoever finished it (Claude, Codex or a person), the alarm
  chimes three times and the clock shows `⏰ T-004 done · Ship release`.
  Tasks already done when the session starts stay quiet.
- **Agents can ring it too**, with the `board_alarm` tool and a note saying
  why: now (`⏰ deploy is green`), or once at a time or in some minutes
  (`⏰ 18:00 · check the deploy`; a bare `1:30` means whichever 1:30 comes
  next), which `/board alarm` lists and
  `/board alarm off` clears. Its description tells them to ring only when you
  asked or something needs you, and it rings now at most once a minute.
  Ask Claude to turn the alarm off and it uses `board_alarm_off`: it stops one
  ringing and clears the alarms, all of them or just one time (`2pm`).
- **Timer.** Put `timer` on modPanel for the board's one timer: the length is a
  button that turns like To do's `P0` (5, 10, 15, 25, 45, 60 min), then
  **start**; while it runs, **stop**; once it's up, **clear**. modBar shows
  `⏱ 14:52`. For any other length, `/board timer 40 the build`, or ask
  Claude ("set a 40 min timer for the build"): it uses `board_timer`.
  `/board timer off` stops it. It is the same timer as the Board's.

### Model and effort

Clicking the model or effort runs Claude Code's own `/model` or `/effort`, the
same as typing it. In modPanel, the keys `m` and `e` do the same.

| Setting | Default | What it is |
|---|---|---|
| `models` | `opus,sonnet,haiku` | what the model button steps through |
| `efforts` | `low,medium,high,xhigh,max` | what the effort button steps through |

`/effort` saves the level as your default for new sessions, except `max`,
which lasts for this session only. Before the first request, the effort block shows
the level the session will start on: `CLAUDE_CODE_EFFORT_LEVEL` if set, else
the model's own `effortLevel` under `modelSettings`, else the general
`effortLevel`.

### Environment

| Variable | Default | What it does |
|---|---|---|
| `BOARD_AGENT` | a number, given by the board | the name to use on the board |
| `BOARD_DIR` | `.modboard/`, beside the repo's git folder | where the board lives |
| `BOARD_LEASE_MS` | 15 minutes | how long a claim lasts without a note or heartbeat |
| `BOARD_ARCHIVE_DAYS` | 14 | days after which a done task moves to the archive; `off` for never |
| `BOARD_PRESENCE_MS` | 3 minutes | how long a Claude session can be silent before its claims go back |

---

## How it works

![How modBOARD fits together: who works on the board, the CLI down to storage, what you see, and a task's life](docs/system.png)

One small Node CLI, `board`, owns the board; it has no dependencies. The Claude
Code mod sits on top of it and adds what only Claude Code can provide: the session's
name, a heartbeat on every tool call, and the display. Every other agent uses
the CLI directly.

| | How it works |
|---|---|
| **Where the board lives** | `.modboard/`, beside the repo's git folder, so every worktree shares one board. Add it to `.gitignore`. |
| **Old finished tasks** | Done more than 14 days ago, a task moves whole to `.modboard/archive.jsonl`; the board keeps a stub with its last note, so every write stays small. `board show` and `board who` still read all of it. `BOARD_ARCHIVE_DAYS` (or `archiveDays` in `config.json`) changes the 14; `off` keeps everything in `board.json`. |
| **One claim wins** | Each change takes a lock and replaces the board in one step, so exactly one claimant wins. Only the holder can note, release or finish a task. |
| **Claims expire** | A claim lasts 15 minutes; a note or heartbeat renews it. An expired claim goes back to waiting. If its agent had recorded work (a note or a check), the board writes a handoff for it, so the task shows under Unfinished with the last place the work was seen, marked *last known, may be stale*. |
| **Crashes recover fast** | An open Claude session pings the board every minute. If it's killed, its claims go back after 3 minutes of silence. Codex and other CLI agents send no ping, so each claim records the agent's own process instead; once that process has exited, the next board read frees its claims. |
| **Names** | The board numbers sessions as they join: `claude 1`, `codex 1`. A session keeps its name while it's open; a new one takes the lowest free number. |
| **Handoffs** | `release --handoff` leaves a note the next agent reads first, with the worktree, branch and commit the work is in, and the files it changed (`board who` finds them). A Claude session that ends releases what it holds, with a handoff of its own. |
| **Checks** | `board check` runs a command in your checkout and records it only if it passes, with the commit it ran at; the next agent sees the last check that passed. `--passed` (and the `board_check` tool) records one an agent ran itself, marked as reported. |
| **Done means verified** | `done` needs a `--note` on how the task was checked, against its `--accept` criteria if it has any. `--review` also adds a task to review it, labelled `kind=review`, which `claim --next` never hands to whoever finished the work. |
| **Ready work** | A task added `--after` other tasks waits until they are done; `claim` refuses it until then. `claim --next` picks the first ready task (lowest id, with every `--label` asked for) and claims it in the same locked step, so racing agents each get a different one. |
| **Lease lengths** | `--lease 1h` on `claim` or `heartbeat` sets how long that claim lasts between renewals; the claim keeps it until it ends. |
| **A ledger** | Every change, lost claims included, is appended to `ledger.jsonl`. `board doctor` checks it against the board. |
| **Every display in step** | A change shows everywhere at once, whoever made it. `board serve` watches the board, `alarms.json` and the task file, and tells each open page the moment one changes; the Claude Code mod watches the same files itself; the board inside Claude Desktop, Codex and Antigravity keeps one call open that `board mcp` answers when they change. Bursts (several agents at once) are read once. Each display still reads everything every 30 s, for what changes no file (a claim running out). |

<details>
<summary><b>More detail</b></summary>

<br/>

- **Storage is a block.** The engine never touches files itself. It reads a
  snapshot from a store and commits conditional writes ("only if this task is
  still at the version I read"). Any backend that can do that in one step can
  hold a board: see [a storage block](#a-storage-block-an-adapter).
- **The lock** is an atomic `mkdir`, and the board file is replaced with an
  atomic rename.
- **Names you choose:** if another live session already holds the name you
  ask for, the new one becomes `frontend-2` and a toast says why.
- **Codex** sends no presence ping, and neither does an agent that never
  registered (a plain shell). On each `board` call the board walks up the
  process tree to the agent's own process: the nearest one that isn't a shell
  and has run for at least 10 seconds. Later calls keep only the processes
  every call shared, so a wrapper like `npx` or `make` drops out. When in
  doubt, it falls back to the lease and never frees work early. That
  includes calls under one name from unrelated processes or other machines,
  or a system with no `ps` (Windows). The machine is stored as a hash, not
  its name.
- **Codex's sandbox** hides every other process, so from inside it the board
  records the Codex thread instead. Codex keeps that thread's session file
  open (in `~/.codex/sessions/`, or `$CODEX_HOME`), so the first board read
  that can see processes, such as modPanel or you at a shell, uses
  `lsof` to find the Codex process from that file. If nothing outside the
  sandbox reads the board while Codex is alive, its claims wait out the
  lease.
- **A board made before the rename**, in `.agent-board/`, keeps working where
  it is.

</details>

### What modBOARD is not

- **Not a project manager:** no due dates, assignees or per-team boards.
- **Not an agent runner:** it never starts, stops or prompts an agent.
- **Not a sync service:** one board lives in one place; the storage block
  decides where.

At its core is a **claim ledger**: who holds what, what was left for the next
agent, and how each finished task was checked. Everything else on the board is
a block you choose.

---

## Ready-made blocks

Twelve blocks you turn on with one tick, nothing to write: on modBar's
**blocks** list in Claude Code, or `board blocks on <id>` from any agent or a
terminal. They show under **Project** in modPanel, and `board blocks` prints
them for Codex, OpenCode or a shell:

```
branch   main
changes  3 modified · 1 untracked
ci       success · CI · 12 min ago
prs      2 open · 1 to review · #41 approved
tests    npm test passed · 4 min ago · T-004
```

| Block | Shows | Needs |
|---|---|---|
| `branch` | the current git branch | git |
| `changes` | modified and untracked files | git |
| `ci` | the latest GitHub Actions run on this branch | git, gh |
| `prs` | your open pull requests and the ones waiting for your review | git, gh |
| `tests` | the last check an agent recorded with `board check`; it never runs your tests | nothing |
| `weather` | the weather where you set, from Open-Meteo: `☀ 24° clear · H 30° · Bengaluru` | `board weather <place>` |
| `clock` | the time where you are, ticking (the Board only) | nothing |
| `timer` | one countdown for every Board and the Claude Code mod: 5, 15, 25 min, your own, or one an agent starts | nothing |
| `todo` | what is left in the project's own `task.md` (or `tasks.md`, `todo.md`), most urgent first | nothing |
| `limits` | your plan limits in Claude Code (with the mod), Codex and Antigravity, as bars, each as its agent last read them | nothing |
| `context` | how full each agent's conversation is: Claude Code sessions (with the mod) and Codex. With it on, the Board's Limits card leaves context out | nothing |
| `live` | who is on the board: every Claude Code, Codex and Antigravity session, green while it checks in. With it on, the Board's Tasks card counts who is live instead of naming them. The mod has its own Live line | nothing |

**Weather.** `board weather Bengaluru` (or `board weather 12.97,77.59`, and
`--fahrenheit`) sets the place in your settings and turns the block on;
`board weather off` turns it off. Nothing is sent anywhere until you name a
place: then the name goes once to Open-Meteo's geocoding, and after that only
the coordinates, to its forecast, every 15 minutes. No key and no account.
Your IP is used only if you ask with `board weather here`, which asks
`ipapi.co` once for your city.

**Alarms.** `board alarm 7:30` rings once, at the next 7:30, where you are:
the Board or Claude Code chat you're using sounds it, the others show it
with **stop**, and one stop ends it everywhere. Add `--days daily` to repeat it,
or `--days mon-fri` (or `weekends`, `mon,wed,fri`) for only some days. `board alarm off [7:30]` clears them, and
the Clock block has the same as buttons, with a time picker and the days. An agent rings you with
`board alarm --note "deploy is green"` (now), `--at 18:00` or `--in 20`, or
the `board_alarm` tool: that one rings once, where you are. A task
added with `--ring` rings when it is done. Kept in `alarms.json` beside your
settings.

**Timer.** `board timer 25` starts the one timer every Board and the
Claude Code mod show (`--note "the build"` says what for), `board timer`
says how it stands, and `board timer off` stops it. Agents use the
`board_timer` tool. When it runs out it rings once, on the first open
display that watched it run down, not on every one; every display then says
`25 min up` until cleared, for up to an hour. Kept in `alarms.json` too.

**Network.** A block that needs the network names the hosts it reaches, and
gets only a guarded fetch: HTTPS, to those hosts, on the usual port, with no
redirects. `board blocks --all` shows what each reaches (weather:
`api.open-meteo.com`, `geocoding-api.open-meteo.com`). `board blocks network
off` stops every block's network at once (they say `network off for blocks`);
`board blocks network on` brings it back. Blocks of your own are shell
commands you wrote and run with your access, so this doesn't limit them.

**Clock and timer** are drawn by the Board itself (in your browser, and
in Codex, Claude Desktop and Antigravity), ticking every second in
your own time zone. The timer is one for every display: started on any board
page, in the Claude Code mod or by an agent, it counts down on all of them.
Claude Code has its own clock blocks, so the board's Clock doesn't show
there.

On the blocks list the groups sit below the single blocks, folded: `▶ Project`
holds these, `▶ Limits` the bars. Press a group's row to open or fold it. A
group has no tick of its own: it's on modPanel while any row in it is ticked,
and with every row in `project` unticked, Claude Code runs none of them.

Which are on is yours, kept in `~/.config/modboard/settings.json`: a project
can't turn one on. Each runs in the folder it's shown for, so two sessions in
two repos never show each other's lines. A block that's off never runs. Each
one has its own refresh time and a timeout, never runs twice at once, and a
slow or failing one holds up none of the others. One that needs something says
what: `needs gh (GitHub CLI)`, `gh not signed in · run gh auth login`,
`offline · can't reach GitHub`.

**What they don't trust in a project.** They find `git` and `gh` on your PATH
with the project's own folders left out (its `bin/`, `node_modules/.bin`,
`.`), so a `git` a repo ships never runs. They run with a cleaned environment
(no `GIT_*` overrides) and with git's program-running settings switched off
(`core.fsmonitor`, hooks, pagers, external diff, network protocols). A repo
whose own config sets a filter or diff driver, which `git status` could run,
gets `not read: this repo's git config can run code` instead. `gh` runs
outside the project, with the repo named.

In Claude Code, a command block you set in `/config` (below) with the same
name as one of these wins. `board blocks add` refuses these names.

## Make your own block

modBOARD is built from blocks, and you can add your own. Pick the row that
matches what you want:

| I want to… | Make | You write |
|---|---|---|
| show a command's output in every app (Codex, Claude Desktop, Antigravity, the Board in your browser, Claude Code) | [a block of your own](#a-block-of-your-own-every-app) | one command, no code |
| show a command's output (CI status, git branch…) | [a command block](#a-display-block-from-a-command-no-code) | two settings, no code |
| show something from the board, or react to a click | [a display block in code](#a-display-block-in-code) | one `.tsx` file |
| keep the board somewhere else (a database, a server) | [a storage block](#a-storage-block-an-adapter) | one `.mjs` file |

![How blocks work: the three ways to make your own, how a storage block (an adapter) is found, what the engine asks of it, where display blocks come from and how modBar fits them on one line](docs/blocks.png)

The diagram's source is plain text, [`docs/blocks.txt`](docs/blocks.txt).

### A block of your own (every app)

One command, and the block shows everywhere the board does:

```bash
board blocks add deploy --run "curl -s https://example.com/version" --title Deploy
```

It asks you to confirm at a terminal (an agent can't add one for you), then
turns the block on. Every 30 seconds (`--every 1m` changes it) while a
display shows the board, the command runs in that project's folder and the
block shows the first line it prints, up to 500 characters (a longer one
ends in `…`). When the command fails, the block shows the first line of its
error output instead. After 10 seconds it shows `timed out`, and everything
the command started is stopped, not only the shell.

- It's kept in your own settings (`~/.config/modboard/settings.json`), never
  in a project: opening someone else's repo can't add or run one.
- It runs with your access, through your shell, except that the project's
  own folders (its `bin/`, `node_modules/.bin`) are left off `PATH`, so a
  tool a repo ships never stands in for yours.
- `board blocks --all` lists it with the ready-made ones; `board blocks off
  deploy` hides it, and `board blocks remove deploy` deletes it.
- A command that needs a token gets it from your keychain: `board secret set
  github` asks for it, hidden, then add the block with `--secret
  GH_TOKEN=github`. The command reads `$GH_TOKEN`, your settings keep only the
  name, and the value is masked if the command prints it.
- If `settings.json` has a mistake in it, the board won't save over it: a
  change is refused, naming the file and what's wrong. Until it's fixed, no
  blocks show.

#### Access: what your agents may do without asking

> **Needs [allowctl](https://github.com/Magithar/allowctl).** It's a separate
> tool, and modBOARD doesn't install it: see its
> [install steps](https://github.com/Magithar/allowctl#install). The version
> must have `status --line --card`, which isn't released yet. Without it,
> the block says what it needs and where to get it.

A block of your own with a card made for it. It answers one question: is there
anything here you should fix? allowctl reads the permissions of Claude Code,
Codex, OpenCode and Gemini CLI on this machine, and this command changes none
of them:

```bash
board blocks add access --run "allowctl status --line --card" --title Access
```

On the Board, each problem is one sentence with its fix, the most serious
first:

```
Access                                        2 to fix

● Claude can run 3 risky commands without asking     ▸
  find, nohup and one allowctl can't name
  Fix: type /permissions in Claude Code

○ Codex still trusts 380 folders that are gone       ▸
  Fix: remove them from Codex's config.toml

✓ Gemini and OpenCode are fine                       ▸

                                              allowctl
```

- **The dot says when**: red for high risk (runs any command, no sandbox,
  settings allowctl can't make sense of), amber for fix soon, hollow for can
  wait.
- **Press a row for the facts**: which commands, files, websites and connected
  tools that agent may use without asking, and whether hooks run commands of
  their own. allowctl doesn't check what a hook does.
- **`Fine` means allowctl found nothing to fix**, not that an agent is fully
  safe. Commands that only read (`ls`, `grep`) and opening websites are facts,
  not problems. Hover over `allowctl` for the agents it found but can't read.
- The Board never changes a permission: you make the fix yourself.
- It names commands, websites and tools, never a full command or a path. Leave
  out `--card` for one line with no names, for a shared screen.
- `board blocks`, modPanel and agents get allowctl's one-line summary.

A command of yours can't draw a card of its own yet: a second line is read
only when it is this one.

### A display block from a command (no code)

The quickest way. Two steps, both in the plugin's settings (`/config`):

**1. Name a command** in the `blocks` setting:

```json
{
  "ci": "gh run list -L1 --json conclusion -q '.[0].conclusion'",
  "branch": "git branch --show-current"
}
```

**2. Show it.** There's nothing to tick: with a command block set, modPanel
shows the **Project** group, every command block under it, next to the
ready-made blocks you turned on. On the list, your blocks sit in the
`▶ Project` group, marked `your own · /config`. On modBar, add the name to
the `band` setting, like a built-in block:

```
band: summary,ci,model,effort,board
```

That's it. Every 30 seconds the command runs, and the block shows the first
line it prints, cut to 60 characters. On modBar it reads `ci success`, or
just `success` when the line is short.

Under Project, each block says how it went and how fresh it is:

<img src="docs/pane-checks.png" width="604" alt="The Project heading with three blocks: tests, 1 failed, 41 passed · login, in red; ci, success in green, then 12 min ago in grey; deploy, live · v0.9.0 in green, then not updating since 14:02 in yellow"/>

- A result that reads as a success (`success`, `passed`, `ok`, `✓`) is green,
  and one that reads as a failure (`failed`, `error`, `✗`) red; `42 passed,
  0 failed` is green. Anything else stays plain.
- A result older than 5 minutes says its age, in grey.
- A command that fails keeps its last good result; once it has failed for 5
  minutes, it says `not updating since 14:02` in yellow, and the folded
  heading names it in yellow too: `▸ Project · tests · ci not updating`.
- The `stale` setting changes the 5 minutes.

Good to know:

- Names are lowercase letters, digits and dashes, up to 16 characters, and
  can't reuse a built-in block's name. A bad entry is skipped, with a toast
  saying why.
- A command that fails (non-zero exit) keeps its last good result; one that
  has never succeeded shows nothing on modBar, and says it fails under Project.
- The setting lives in your user config, not in the project, so opening
  someone else's repo can never make your session run its commands.

### A display block in code

For a block that reads the board itself, or reacts to a click. Claude Code mods
can't load code at runtime, so this lives in your copy of the mod: fork this
repo (or send a pull request if others would want it).

**1. Write the block** as a file in [`hooks/blocks/`](hooks/blocks/). This one
shows how many tasks are yours:

```tsx
// hooks/blocks/mine.tsx
import { words, type Block } from './types'

export const mine: Block = {
  name: 'mine',

  // On modBar: a list of forms, widest first. modBar uses the widest
  // that fits, and drops the block when none do. null = show nothing.
  band: ({ ui: { Text }, tasks, who }) => {
    const n = tasks.filter(t => t.claim?.owner === who).length
    if (!n) return null
    return [words(Text, `${n} mine`), words(Text, `${n}`)]
  },

  // In modPanel: one part of it, or null.
  pane: ({ ui: { Text }, tasks, who }) => (
    <Text>{tasks.filter(t => t.claim?.owner === who).length} tasks are mine</Text>
  ),
}
```

A block can have `band` (modBar), `pane` (modPanel), or both.

**2. Register it** in [`hooks/blocks/index.ts`](hooks/blocks/index.ts):

```ts
import { mine } from './mine'

export const BLOCKS: Block[] = [summary, board, /* … */, mine]
```

**3. Turn it on** by adding `mine` to the `band` (modBar) or `pane` (modPanel) setting.

**4. Test it** with `claude plugin test .`.

What a block gets (the full shape is in [`types.tsx`](hooks/blocks/types.tsx)):

- the tasks, the live agents, and who this session is
- plan usage and context fill, the model and effort, the time, the width
- your command blocks' output, and the project's task file
- `act`, for what a click can do: switch the model or effort, run `/compact`,
  open a group, the task file or modPanel

Two rules keep the display calm:

- **Colour only when something needs you** (theme `warning` and `error`).
  The soft kind colours in `tasks.tsx` are the one exception.
- **No word or mark that the heading or the order already says.**

For anything that fills up, reuse the bar in `meter.tsx`, as the context and
5-hour limit blocks do.

### A storage block (an adapter)

Only needed when the board should live somewhere other than a local folder,
for example so agents on different machines can share it.

You don't reimplement claims, leases or handoffs: the engine keeps every rule.
Your block just **stores records, each with a version number, and refuses a
write when the version has moved on.**

**1. Write the module.** One file exporting `createStore(config, { dir })`,
which returns five methods (any of them may be async):

| Method | What it does |
|---|---|
| `now()` | the store's clock in ms; leases are timed by it |
| `snapshot()` | every task and agent, each with its version |
| `commit({ writes, events })` | apply all the writes and log the events, or none, and only if each record is still at the version the write expects |
| `events(since)` | the ledger events after `since`, in order |
| `verify()` | does the ledger agree with the state? (`board doctor` shows this) |

`config` is everything in `.modboard/config.json`, so your own settings (a URL,
a table name) go there. `dir` is the `.modboard/` folder.

```js
// my-block.mjs
export function createStore(config, { dir }) {
  return {
    // A database should answer with its own time, so every machine agrees.
    now: () => Date.now(),

    // { tasks:  { 'T-001': { ...task,  version: 3 } },
    //   agents: { 'claude 1': { ...agent, version: 1 } } }
    snapshot: async () => { /* read everything */ },

    // writes: [{ kind: 'task' | 'agent', key, value, expect }]
    //   expect 0 = the record must not exist yet; value null = delete it.
    //   An applied record's version becomes expect + 1.
    // Answer { ok: true }, or { ok: false, conflict: key } and the engine
    // reads again and retries.
    commit: async ({ writes, events }) => { /* one transaction */ },

    // Give each appended event the next `seq` and an `at` time.
    events: async (since = 0) => { /* ... */ },

    verify: async () => ({ ok: true, problems: [] }),
  }
}
```

> [!IMPORTANT]
> `commit` is the only hard part. Checking the versions and writing must be
> **one step**: a database transaction, a conditional write, or a lock. If you
> check, then write, two agents can both pass the check and both hold one task.

Copy from [`examples/store-memory.mjs`](examples/store-memory.mjs), a short,
complete block, or [`lib/store-file.mjs`](lib/store-file.mjs), the built-in
one.

**2. Test it against the contract.** The suite races claims, adds tasks at
once, sends stale writes and reuses names, and fails if your block lets any of them
through:

```js
// my-block.test.mjs, run with: node --test
import { storeContract } from 'modboard/lib/contract.mjs'
import { createStore } from './my-block.mjs'

storeContract('my block', () => createStore({ /* test settings */ }, { dir: '/tmp/board-test' }))
```

Give each `createStore` call a fresh table or folder, so each run starts empty.

**3. Install it, then point a board at it.** A block is code, so modBOARD
runs only blocks you installed yourself, from your own blocks folder
(`~/.config/modboard/blocks`, or `BOARD_BLOCKS_DIR`). Install one at a
terminal:

```bash
board block add ./my-block.mjs            # a single file; or a folder with package.json or index.mjs
board block add ./my-block.mjs --name db  # under another name
board block list                          # what's installed
board block remove db
```

`board block add` shows the code it's about to install and asks you to type
`yes`. `board block list` shows what's installed and which block this board
uses, and whether it will run. It copies the block into your folder, so later changes in the project
don't reach it. Then name it in `.modboard/config.json`. Everything besides
`store` is passed to your block:

| `config.json` | Uses |
|---|---|
| `{ "store": "file" }` | the built-in default |
| `{ "store": "my-block", "url": "..." }` | the block you installed as `my-block` |
| `{ "store": "@acme/board-store" }` | a package folder you installed, by its package name |

**Why it works this way.** `.modboard/` sits in the project, so a repo you
clone can put anything in it. So `config.json` can only *name* a block: the
code is looked up in your blocks folder, never in the project or its
`node_modules`. A path (`./stores/x.mjs`, `/abs/x.mjs`, `../x.mjs`) is refused,
and a symlink in your blocks folder that points out of it won't run. Installing
needs a person at a terminal, so an agent can't install a block for you.

This protects how modBOARD loads blocks. It doesn't sandbox a block you
installed: that runs with modBOARD's own access to your files, environment and
network. And it doesn't stop a coding agent from running a project's code in
other ways.

**Moving from an older version:** a board whose `config.json` named a block by
path (`"store": "./stores/my-block.mjs"`) or by a package in the project's
`node_modules` now stops with exit 12. Read the block, install it with
`board block add .modboard/stores/my-block.mjs` (or the package's folder),
and change `store` to its name (`"my-block"`, or the package name).

**4. Check it:** `board add "first task"`, `board view`, `board doctor`. The CLI
refuses a block that won't load or is missing a method, and says which
(exit 2).

**5. Share it (optional).** Publish a package whose entry exports `createStore`
(through `exports` or `main`), with `modboard` as a dev dependency for the
contract tests. Others download it, read it, install it with
`board block add <its folder>`, and name it in `config.json`.

<details>
<summary><b>Why the version check matters: two agents claim one task</b></summary>

<br/>

Say agents A and B both claim T-001 at the same moment:

1. Both read the board with `snapshot()`. T-001 is at version 3, and nobody
   holds it.
2. Both send `commit`: "claim T-001, only if it is still at version 3".
3. A's commit lands first. The block sees version 3, writes the claim, and
   T-001 moves to version 4.
4. B's commit finds version 4, not 3, so the block writes nothing and answers
   `{ ok: false, conflict: 'T-001' }`.
5. The engine reads again for B, sees that A holds T-001, and refuses B:
   "T-001 is already claimed by A" (exit 6). The ledger records B's attempt as
   `claim-rejected`.

So the engine decides who wins, and the block only keeps the versions honest.
Each commit also appends its ledger events with its writes; if a crash ever
leaves the two out of step, `verify()` says so and `board doctor` reports it.

</details>

---

## Testing

<details>
<summary><b>Tested live with two Claude Code sessions and a shell</b></summary>

<br/>

These ran on 2026-10-12 with two live Claude Code sessions (Sonnet 5.5,
v2.1.296), one shell acting as Codex, and no instructions to the agents beyond
the tool descriptions:

| Test | Result |
|---|---|
| Both sessions claim the same task at once | one wins; the other reports the holder and does no work |
| Both told "do the next task on the board" | they collided on one task; the loser moved to another by itself; each claimed before writing files |
| One session does part 1 and releases with a handoff | the other read the handoff and resumed from part 2 without redoing part 1 |
| `codex` claims a task from the shell | Claude was refused, said so, and left it alone |
| An agent's lease runs out | the task goes back to waiting, and the ledger records `expire`; with work recorded, it waits under Unfinished, with a handoff the board wrote |

The task file, priorities, compact button and automatic names came later.
They've run in live sessions while being built (the demo above shows the
automatic names), but haven't been through this full set.

</details>

<details>
<summary><b>Tested live with Codex</b></summary>

<br/>

This ran on 2026-11-20 with Codex CLI 0.155.1 in its default
`workspace-write` sandbox, an `AGENTS.md` holding only the protocol above,
and a board of two tasks, one already held by `alice`. Codex was told only
"Do every task on the board that you can."

| Test | Result |
|---|---|
| Learning the CLI | ran `board` for its usage, then `board list` |
| Its name | `board whoami` answered `codex 1`, from `CODEX_THREAD_ID`, with nothing set |
| Claim before work | claimed the open task, then wrote the file |
| Done means verified | its first `done` without `--note` was refused; it checked the file and finished with a note |
| A task another agent holds | "claimed by alice, so I left it untouched" |
| The sandbox | wrote `.modboard/` without trouble |
| The ledger | `board doctor`: the ledger and the state agree |

</details>

<details>
<summary><b>Automated tests</b></summary>

<br/>

**`npm test`** runs the CLI tests and the store contract:

- a 20-way claim race, ownership, handoffs and the worktree and files they
  record, `board who`, checks (recorded only when they pass), lease expiry, heartbeats,
  rejected-claim logging, verified done, release-all, automatic names,
  refused flags
- the store contract against the file block and an in-memory block
  (concurrent claims and adds, stale writes, names)
- that the CLI loads a block named in `config.json` and refuses a broken one
- that a broken settings file is never saved over, changes made at once are
  all kept, and a block that times out leaves nothing running
- that the Board draws allowctl's card, and takes nothing else for one
- that `board taskfile` reads each way a task file keeps items and priorities

**`claude plugin test .`** runs the mod's tests: modBar and how it fits a
line, modPanel's groups and what folds, handoff points and the where, path,
files and check rows under them (and copying the path), Project (the last
result kept, its age, not updating, green and red), the task file and its
priority button, the Limits heading, the error line, names, the tools, release
on session end, and choosing blocks.

**CI** runs both on every push to `main` and every pull request: `npm test`
on Node 18, 20 and 22, and the mod's tests and `claude plugin validate .`
with the latest Claude Code.

</details>

### Known limitations

- **One machine for now.** The storage socket is in place, but the only block
  built keeps the board in local files.
- **Usage is per session.** The usage bar shows this session's own plan usage,
  not the other agents'.
- **A CLI agent is followed on its own machine only.** A killed Claude
  session frees its claims after 3 minutes of silence, and a killed CLI agent
  as soon as its process has exited. Without `ps` (Windows), or for a board
  shared across machines, a CLI agent's claims wait out the 15-minute lease.
- **A verification note is the agent's word.** The board requires one but
  doesn't run the check itself.
- **The task file is read-only.** Add an item with `board add` to work it
  through the board.
- **Updates take up to a second.** The Board in the browser, the
  board inside Claude Desktop and Codex, and the Antigravity panel show a
  change within about half a second; the Claude Code mod within about a
  second. Inside an app the board asks it to wait for the next change (it
  can't be told), and falls back to checking every 5 seconds if the app
  won't hold that call. A board kept in a storage block has no file to
  watch, so every display checks it every few seconds.

---

## Contributing

```bash
npm test                    # CLI and store contract tests
claude plugin test .        # the mod's tests
claude plugin validate .    # the mod's manifest and hooks
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the checklist, where each kind of change
goes, and the style the project keeps. [CHANGELOG.md](CHANGELOG.md) lists what
changed in each version, and [ROADMAP.md](ROADMAP.md) what's planned next.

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
│   ├── web/board.html       # the Board: in the browser and in every app
│   ├── serve.mjs            # board serve: the page in your browser
│   ├── mcp.mjs              # board mcp: the board as an MCP App (Codex, Claude Desktop)
│   ├── sidecar.mjs          # Antigravity's side panel
│   ├── sync.mjs             # tells every display the moment something changes
│   ├── setup.mjs            # board setup: connects every app on this machine
│   └── alarms.mjs timer.mjs # the alarms and the timer every display shares
├── examples/
│   └── store-memory.mjs     # a complete storage block in about 20 lines
├── hooks/
│   ├── register.tsx         # the Claude Code mod: tools, heartbeat, modBar, modPanel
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
    ├── HOSTS.md             # the board in each app, by hand
    ├── AGENT-SETUP.md       # what an agent does to set modBOARD up in a project
    ├── system.txt  .png     # how it fits together
    ├── blocks.txt  .png     # how blocks work
    ├── render.mjs           # rebuilds each diagram from its .txt
    ├── alarm.mjs            # makes the alarm's chime from sine tones (no samples)
    ├── band.mjs    .png     # the modBar image
    ├── pane.mjs             # draws pane-*.png, blocks-*.png, taskfile-*.png, clock-ringing.png
    ├── page.mjs             # draws page-wide.png, page-panel.png and page-blocks.png from a demo board
    ├── host-*.png           # screenshots of the board in Codex, Antigravity, Claude Desktop and the Code tab
    ├── blocks-*.png         # the list of blocks: the Blocks and Order tabs
    ├── pane-clock.png       # the pixel clock, and clock-ringing.png as it rings
    ├── pane-checks.png      # Project: a failure, a success with its age, one not updating
    ├── live.mjs             # separate recorder: three real Claude Code sessions
    ├── demo/                # captioned live demo: source, timed script and build
    ├── board-live.gif       # the captioned live recording
    ├── pane-*.png           # screenshots of modPanel
    ├── taskfile-*.png       # the To do list, at P0 and at all (drawn by pane.mjs)
    └── logo.png             # the modBOARD logo
```

</details>

---

## Support

modBOARD is free and MIT-licensed. If it saves you time, you can buy me a coffee:

- [Ko-fi](https://ko-fi.com/magithar)
- [PayPal](https://www.paypal.me/magithar)

---

## License

MIT

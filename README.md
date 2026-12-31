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
  <a href="docs/REFERENCE.md">Reference</a> ·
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

![Two real Claude Code sessions share modBOARD: claude 1 claims a task, claude 2 is refused it and takes the next one, claude 1 stops partway and leaves a note, and claude 2 picks the task up from it. All three tasks end done](docs/board-live.gif)

Two real Claude Code sessions sharing one board, in 23 seconds (the waits are cut):

1. **Claim before work.** `claude 1` claims T-001. `claude 2` is refused it, and takes T-002 instead.
2. **Hand off with context.** `claude 1` stops partway through the README. Its note says what's done and what's left, and the board adds the branch, the folder and the files.
3. **Pick up where it stopped.** `claude 2` takes the README over and finishes it, ending at `Done · 3`.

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
says what it would change in each, and connects the ones you say yes to. To see
the board right away, run `board open`; your apps show it once you restart
them, and it tells you how.

The board lives in a `.modboard/` folder in your project. In a git repo,
`board setup` also offers to add it to `.gitignore`.

**3. Add a task.** Or ask your agent to add some.

```bash
board add "Add a login page"
```

**4. See the board.** It's one board. Open it from wherever you are:

| Where you are | What you do |
|---|---|
| **Claude Code** | type `/board` (after a restart), or press **modBOARD** above the prompt |
| **Codex, Claude Desktop, Antigravity** | ask *"show the board"* |
| **Your browser** | press **open in browser ›** at the top of the board in Claude Code, or run `board open` in a terminal |
| **A terminal** | `board list` |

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
| **.gitignore** | adds `.modboard/`, in a git repo that doesn't ignore it yet |

- `board setup --dry-run` shows what it would change, and changes nothing.
- In chat, ask any agent to *"set up the board"*: it shows you that list,
  and once you say yes, runs `board setup --yes`.
- Running it again is safe: what is set up already is left alone.
- The folder you run it in is the default board, for apps that don't know
  your project.
- [docs/HOSTS.md](docs/HOSTS.md) covers each app by hand, and says which
  have been tried.

**To update later:** `npm update -g modboard`, then `board setup`. It updates
each app still holding the old version (`update the mod (0.15.0 → 0.16.0)`).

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
note or a finished task in one shows in all the others the moment it happens,
and so do the blocks you turn on and the cards you resize. Each app has its
own notes in
[docs/HOSTS.md](docs/HOSTS.md).

### In Claude Code

One line sits above the prompt, in a terminal and in the desktop app's Code
tab: what needs you, what's ready and what's in progress.

<p align="center">
  <img width="720" src="docs/band.png" alt="The line above the prompt: ● 1 needs you in yellow · 3 ready · 1 in progress in green, and at the right end edit in orange and modBOARD in green, beside Claude Code's [-]"/>
</p>

Press **modBOARD** on it, type `/board`, or ask "show the board", and the board
opens in a panel beside your work:

<p align="center">
  <img width="640" src="docs/pane-board.png" alt="The panel as it opens: modBOARD · claude 1, with open in browser › in blue at the right end, then Needs you with the two tasks stopped partway, each with who stopped, in yellow, and pick up, in blue; then the ▾ Tasks heading, its groups indented under it; In progress with each task's kind (feature in soft pink, review in soft violet) and an idle codex 1 row in yellow; Unfinished with ▾ Ghost task: settings screen in bold, opened to its handoff points and where, path, files and check, and ▸ Fix login redirect, a bug, folded; Ready and Done folded; then the task file and Limits, a line each"/>
</p>

**edit** chooses what it shows. More about [the line](docs/REFERENCE.md#the-line-above-the-prompt)
and [the panel](docs/REFERENCE.md#the-panel).

### In Codex, Claude Desktop and Antigravity

Ask "show the board", and it opens beside the chat as a page with cards and
buttons: **Add task**, **Take it** to do one yourself, then **Done**, or **Put back**. In a chat it starts short, with
Needs you and Tasks; **Show the whole board** has the rest,
and **+** beside an item from your task.md puts it on the board.

<p align="center">
  <img src="docs/page-chat.png" width="480" alt="The board as it opens in a chat: Needs you with one task stopped partway, with what to tell your agent and Copy; Tasks with Add task beside its title, two in progress, yours with Done and Put back, one unfinished with its handoff and Take it, one ready with Take it and Remove, and Done folded; then the button Show the whole board"/>
</p>

### In your browser

In Claude Code, press **open in browser ›** at the top of the panel. In the
desktop app the page opens beside your chat, in Claude's own browser; in a
terminal, in your default one. Outside Claude Code, run `board open`. It's the
same page, on this machine only.

![The page: Needs you with two tasks stopped partway, the first with what to tell your agent and Copy; Tasks with Add task beside its title, four in progress, yours with Done and Put back, two unfinished handoffs, each with where, path, files and Take it, and Ready with one task opened to Take it and Remove; Clock, Weather and Timer beside it; From task.md under it, with its priorities and kinds to pick from, a + beside each item, and a count of those on the board](docs/page-wide.png)

**Edit** picks what shows. [More about the page](docs/REFERENCE.md#the-page).

### In a terminal

Under every app is one command that any agent or person can run, wherever
there's a shell: Cursor, Aider, OpenCode, a script, or you.

<p align="center">
  <img src="docs/cli.png" width="600" alt="A terminal. board list: T-002 Set up the database, held by claude 4, and three open tasks. board claim T-004: claimed, Add export to CSV, and that it's yours until you finish it or give it back. board blocks: branch, settings; changes, 1 modified, 1 untracked; tests, npm test passed"/>
</p>

A claim made here shows everywhere else at once. At a terminal you
are `human`, and the page calls you `you`; an agent or a script gives its name with
`--as <name>` or `BOARD_AGENT`. `board help` lists the commands, and
[Everyday use](#everyday-use) shows them at work.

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
No. `board setup` offers to add it to `.gitignore`. Every worktree of the repo shares the one board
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
board help                                # every command; board help claim for one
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
board add --todo "signup crash"           # put that item of your task.md on the board
board remove T-001                        # take back a task nobody has started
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

`board tail` prints one line an event (`14:05  claude 1  claimed T-004`) until
you stop it. Pipe it into your own script to post to a chat or start an agent
when something happens; the board itself never does.

Each command answers in a line or two (`added T-001 …`). Add `--json` for the data instead.

A handoff and a check record the worktree, branch and commit they were made
in, whether anything was uncommitted, and the files the work changed, so the
next agent knows where the work is and what last passed there. `board who
<file>` reads those back: which agents changed a file, and on which task. `board check --passed` records a check you
already ran yourself, without running it again.

Every other command, the exit codes and the tools Claude Code gets are in the
[reference](docs/REFERENCE.md#commands).

---

## How it works

![How modBOARD fits together: who works on the board, the CLI down to storage, what you see, and a task's life](docs/system.png)

One small Node CLI, `board`, owns the board; it has no dependencies. The Claude
Code mod sits on top of it and adds what only Claude Code can provide: the session's
name, a heartbeat on every tool call, and the display. Every other agent uses
the CLI directly.

The board lives in `.modboard/`, beside the repo's git folder, so every
worktree shares it. An agent's claim lasts 15 minutes and each note renews it, so
work held by an agent that died comes back on its own. A task you take yourself is
yours until you finish it or give it back.
[How it works, in detail](docs/REFERENCE.md#how-it-works).

### What modBOARD is not

- **Not a project manager:** no due dates, assignees or per-team boards.
- **Not an agent runner:** it never starts, stops or prompts an agent.
- **Not a sync service:** one board lives in one place; the storage block
  decides where.

At its core is a **claim ledger**: who holds what, what was left for the next
agent, and how each finished task was checked. Everything else on the board is
a block you choose.

---

## Reference

[docs/REFERENCE.md](docs/REFERENCE.md) has everything else: each part of the
board, every setting and block, [making your own
block](docs/REFERENCE.md#make-your-own-block), and [what it can't do
yet](docs/REFERENCE.md#known-limitations).

---

## Contributing

```bash
npm test                    # CLI and store contract tests
claude plugin test .        # the mod's tests
claude plugin validate .    # the mod's manifest and hooks
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the checklist, where each kind of change
goes, the project's structure, and the style the project keeps. [CHANGELOG.md](CHANGELOG.md) lists what
changed in each version, and [ROADMAP.md](ROADMAP.md) what's planned next.

---

## Support

modBOARD is free and MIT-licensed. If it saves you time, you can buy me a coffee:

- [Ko-fi](https://ko-fi.com/magithar)
- [PayPal](https://www.paypal.me/magithar)

---

## License

MIT

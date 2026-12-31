# modBOARD tutorial

modBOARD is one board for every agent and every person, and you decide
what's on it. This walks you from nothing to two agents sharing one board, in
about fifteen minutes. You'll install the CLI, run a board by hand, open it in
Claude Code, hand work from one session to another, read your project's own
task list on the board, and then choose what the board shows, including a
block of your own.

You need Node 18 or newer, git, and (for parts 3 onward) Claude Code
2.1.295 or newer.

**Contents**

1. [Install the CLI](#1-install-the-cli)
2. [Your first board, by hand](#2-your-first-board-by-hand)
3. [Open the board in Claude Code](#3-open-the-board-in-claude-code)
4. [Two sessions, one board](#4-two-sessions-one-board)
5. [Reading the board](#5-reading-the-board)
6. [Your task.md on the board](#6-your-taskmd-on-the-board)
7. [Adding Codex or any other agent](#7-adding-codex-or-any-other-agent)
8. [Making the board yours](#8-making-the-board-yours)
9. [When something looks wrong](#9-when-something-looks-wrong)

---

## 1. Install the CLI

Every agent, Claude Code included, works the board through one command,
`board`. Install it from npm:

```bash
npm install -g modboard
```

Or from a clone, to work on modBOARD itself:

```bash
git clone https://github.com/Magithar/modboard.git
cd modboard && npm link
```

Check it's on your PATH:

```bash
board list
```

Outside a board it answers `(no open tasks)`, and how to add one. That's fine: a board is made
the first time you add to it.

---

## 2. Your first board, by hand

Go to any git repository. The board lives in `.modboard/` at the repo's
root, shared by every worktree of the repo. Keep it out of git, because it's
runtime state (`board setup`, in [part 3](#3-open-the-board-in-claude-code), offers to do this
for you):

```bash
cd ~/code/my-app
echo ".modboard/" >> .gitignore
```

### Add tasks

Give a task acceptance criteria when you can: it's how whoever finishes it
will show it's done.

```bash
board add "Add a login page" --accept "visiting /login shows a form that signs in"
board add "Write the README"
board add "Add dark mode"
```

```
added ○ T-001  Add a login page
added ○ T-002  Write the README
added ○ T-003  Add dark mode
```

### Say who you are

Every change to the board is made by someone. Claude and Codex sessions are
named for you (`claude 1`, `codex 1`), and at your own terminal you are
`human` in the board's records, which your terminal shows as `you`. Here you'll play two agents, so give this one a name:

```bash
export BOARD_AGENT=frontend
```

You can also pass `--as <name>` on any command. A script or an agent that
gives no name is asked for one: `board: who are you? pass --as <name>, or set
it once: export BOARD_AGENT=<name>`.

### Claim, note, release

Claim a task before working on it. Only one claim wins:

```bash
board claim T-001
```

```
claimed T-001  Add a login page
it's yours until 17:33; a note or heartbeat renews it
```

If someone else tries now, they're refused, and the refusal is recorded:

```bash
BOARD_AGENT=backend board claim T-001
```

```
board: T-001 is already claimed by frontend until 17:33
```

An agent's claim is a lease of 15 minutes. Each note renews it, so record progress
as you go. (A task you take yourself, with no name set, has no time limit: it's
yours until you finish it or give it back.)

```bash
board note T-001 "form renders; sign-in call next"
```

Before you stop, record the last check that passed. The board runs it in
your checkout and records it only if it passes, with the commit it ran at:

```bash
board check T-001 "npm test"
```

```
checked T-001: npm test passed at 4f2a9c1; yours until 12:03
```

If you stop before finishing, release the task with a **handoff**: what's
done, what's left, where to look. The board adds the worktree, branch and
commit you're in, and the files your work changed. The next agent starts from it.

```bash
board release T-001 --handoff "form done in src/login.tsx; sign-in call not wired yet, see api/auth.ts"
```

```
released T-001 with a handoff; it's ready for anyone
the work is in /code/app-login · login @ 4f2a9c1, uncommitted changes
```

### Pick up someone's work

Before resuming a task, read it:

```bash
board show T-001
```

```
○ T-001  Add a login page

Accept when: visiting /login shows a form that signs in

- [2026-11-19 11:48] frontend: form renders; sign-in call next
- [2026-11-19 11:48] frontend: CHECKED: npm test (run by the board, passed)
    in /code/app-login · login @ 4f2a9c1
    files: src/login.tsx
- [2026-11-19 11:48] frontend: HANDOFF: form done in src/login.tsx; sign-in call not wired yet, see api/auth.ts
    in /code/app-login · login @ 4f2a9c1, uncommitted changes
    files: api/auth.ts, src/login.tsx
```

Work in that worktree, on that branch. The tests passed at `4f2a9c1`, before
the uncommitted changes, so run them again before you build on them.

### Who changed this file?

Each handoff and check keeps the files its work changed, so you can ask the
board who touched a file before you edit it:

```bash
board who api/auth.ts
```

```
T-001  Add a login page  · frontend · handoff 11:48 · /code/app-login · login @ 4f2a9c1, uncommitted changes
```

The latest first. Claude agents ask the same with the `board_who` tool.

### Done means verified

`done` refuses without a note saying how you checked the work, against the
task's acceptance criteria:

```bash
export BOARD_AGENT=backend
board claim T-001
board done T-001
```

```
board: done needs --note saying how you verified T-001 against: visiting /login shows a form that signs in
```

```bash
board done T-001 --note "ran the app, signed in at /login, landed on /home"
```

```
done ● T-001  Add a login page
VERIFIED: ran the app, signed in at /login, landed on /home
```

`board list` shows what's open, and `board list --all` includes what's done:

```
● T-001  Add a login page
○ T-002  Write the README
○ T-003  Add dark mode
```

`○` is todo, `◐` claimed, `●` done.

---

## 3. Open the board in Claude Code

The Claude Code mod gives a session the board's tools, a line above the
prompt, and the board in a panel, which `/board` opens. Both are made of blocks you
can change later ([part 8](#8-making-the-board-yours)). Connect it once, in
your project, then start a session as usual. Drop the name from part 2 first,
or the session takes it as its own:

```bash
unset BOARD_AGENT
cd ~/code/my-app
board setup        # say yes to Claude Code (and any other app it finds)
claude
```

`board setup` installs the mod for every Claude Code session on this machine,
and connects Codex, Claude Desktop and Antigravity too if you have them. The
board names the session
`claude 1`, and the panel's top line says so. To pick a name
instead, start it with `BOARD_AGENT=frontend`.

Now ask Claude to work the board, in plain words:

> Look at the board and do the next task.

Claude lists the tasks, claims one before writing any files, notes its
progress, and marks it done with a note on how it checked. You don't need
to teach it the protocol: the tools describe it.

Type `/board` to open the panel beside the conversation. It updates the
moment the board changes, whoever changed it.

In the **Claude desktop app**, the panel is in the side panel's **Plugin** tab,
and asking Claude to *show the board* opens it too. For the live page with its
buttons, press **open in browser ›** at the top of the panel: it opens beside
the chat, in the app's own browser. To have that browser start the page itself,
`board launch` adds a `modboard` entry to the project's
`.claude/launch.json`. That entry names this
machine's paths, so keep it out of git. The same board shows in Codex,
Claude Desktop and Antigravity too: [docs/HOSTS.md](HOSTS.md) says how.

<img src="page-wide.png" alt="The page: Needs you with two tasks stopped partway, the first with what to tell your agent and Copy; Tasks with Add task beside its title, four in progress, yours with Done and Put back, two unfinished handoffs, each with where, path, files and Take it, and Ready with one task opened to Take it and Remove; Clock, Weather and Timer beside it; From task.md under it, with its priorities and kinds to pick from, a + beside each item, and a count of those on the board"/>

---

## 4. Two sessions, one board

Open a second terminal in the same repository, or in a worktree of it.
Worktrees share the board:

```bash
claude
```

This one is `claude 2`. Each session's panel names it at the top
(`modBOARD · claude 2`), so you can tell the terminals apart. Tell both
sessions to work the board. What you'll see:

- **They never do the same task.** If both go for T-002, one claim wins;
  the other session is refused, says who holds it, and takes another.
- **Work survives a stop.** If you stop `claude 1` partway, or tell it to
  hand off, it releases with a handoff. The line above `claude 2`'s prompt
  says `● 1 needs you` in yellow, and `claude 2` reads the
  handoff before resuming. In `/board` the handoff shows `where` (branch and
  commit), `path` (the worktree; click it to copy a `cd` to it) and `check`
  (the last check that passed).
- **A crashed session doesn't hold work hostage.** If a session is killed
  outright, its claims come back after its session has been silent for 3
  minutes. A Codex or plain CLI agent's claim comes back as soon as its
  process has exited (or, where the board can't tell, when its 15-minute
  lease runs out). If it had noted progress or recorded a check, the task waits
  under Unfinished, with the last place its work was seen, marked *last
  known, may be stale*.
- **Names don't collide.** A third session becomes `claude 3`. If you name
  sessions yourself and start a second `frontend` while the first is live,
  the new one becomes `frontend-2` and says so.

When a session ends normally (exit, `/clear`), it releases what it holds,
with a handoff note saying it ended and the worktree it was in.

---

## 5. Reading the board

This part shows the default blocks. With them, the display shows what needs
you and is quiet otherwise. Colour means one thing: **yellow or red, look
here.**

### The line above the prompt

```
● 1 needs you · 3 ready · 1 in progress          edit   modBOARD
```

| Part | Says |
|---|---|
| `● 1 needs you` | how many things need you, in yellow, or red when one is urgent: risky permissions, a failed CI run, work someone handed off and nobody has picked up. Click it to open the panel, which lists them first; click it again to close it |
| `3 ready · 1 in progress` | what anyone can claim now, and what is being worked on, in green |
| `edit` | in orange, opens the panel at the list of blocks, to choose what the board shows ([part 8](#8-making-the-board-yours)); click it again to close it |
| `modBOARD` | in green, opens the panel, like typing `/board`; click it again to close it |

The 5-hour and weekly limits and the context are in the panel, where the bars
turn yellow at 70% and red at 90%. In a narrow window the line shortens; `● 1 needs you` is the last to go. With nothing to say, only the counts go.

### The panel: `/board`

```
 modBOARD · claude 1               open in browser ›

   Needs you
   ● T-005 Ghost task
     stopped partway by claude 3   pick up

 ▾ Tasks
   ▾ In progress · 3
     T-004  Add a test script                    you · 5 m
     T-007  Write the README               claude 2 · 12 m
     T-006  Add a LICENSE file                codex 1 · idle

   ▾ Unfinished · 1
     T-005  ▾ Ghost task                 claude 3  pick up
              · layout done
              · saving isn't wired yet

              where  settings @ 4f2a9c1, uncommitted changes
              path   ~/code/app-settings
              files  src/settings.tsx, src/settings.css
              check  npm test passed at 4f2a9c1, before uncommitted changes

   ▸ Ready · 12
   ▸ Done · 3

 ▸ From TASKS.md · 7 open · 2 P0

 ▾ Limits
   Context   ▓▓▓▓▓▓▓░░░  72%   compact

   5-hour    ▓▓▓▓▓▓░░░░  64%   resets 12:00
```

<table>
  <tr>
    <td><img src="pane-board.png" alt="The panel as it opens: modBOARD · claude 1, with open in browser › in blue at the right end, then Needs you with the two tasks stopped partway, each with who stopped, in yellow; then the ▾ Tasks heading, its groups indented under it; In progress with each task's kind (feature in soft pink, review in soft violet) and an idle codex 1 row in yellow; Unfinished with ▾ Ghost task: settings screen in bold, open to its handoff points and where, path, files and check, and ▸ Fix login redirect, a bug, folded; Ready and Done folded; then the task file and Limits, a line each"/></td>
    <td><img src="pane-done.png" alt="Done opened, listing each task's kind and who finished it, you in bold, then … 1 more in blue, and the task file opened at P0, showing its most urgent items"/></td>
    <td><img src="pane-all.png" alt="Ready opened, each task with its kind, the task file turned to all with each item's priority, and Limits folded to its figures"/></td>
  </tr>
  <tr>
    <td align="center">As it opens</td>
    <td align="center">Done and From task.md opened</td>
    <td align="center">Ready, every priority, Limits folded</td>
  </tr>
</table>

- **Needs you comes first**: risky permissions, a failed CI run, and work stopped
  partway, with a fix to press where there is one. With nothing, it says `✓ All clear`.
- **`▾ Tasks` sits over every group.** Click it to fold them all away; it then
  shows the board's totals, so a folded board
  still says where it stands.
- **The headings say what's happening; each row says who.** Bold means it
  opens: the headings, and the title of a task with a handoff
  (`▸ Ghost task`), which shows or hides it. Other titles are plain. A task
  you took yourself says **you** at the right; an agent's says its name, and the
  panel's title says which one is this chat's.
- **Done lists the last five.** Press **… 30 more** for the rest, and **show less**
  to go back.
- **start** and **pick up**, in blue, hand a task to Claude: press one and
  `Start T-009: Add export to CSV` is in your prompt box. Press Enter to send it.
- **A task's kind** sits after its ID: `feature` in soft pink, `bug` in
  soft red, `review` in soft violet, any other kind in grey.
- **Yellow rows need you**: an agent gone idle (`codex 1 · idle`: no note or
  heartbeat for most of its lease), or work stopped partway that nobody has
  picked up.
- **Each heading is a button.** Click it to open or close the group. In
  progress and Unfinished start open, because they need you; Ready
  starts closed, so the board fits on screen. Opened, it shows every
  task.
- **The bars sit under Limits**, one line until a figure passes 70%; then it
  opens. Folded, it keeps the figures, `▸ Limits · context 72% · 5-hour 64%`, in
  the bars' colours, so a limit running out still shows, and says when it's
  back: `5-hour 92%, resets 12:00`. Once a limit resets, its old figure goes;
  the new one comes with your next message.
- **The compact button is always there** while Limits is open, beside the context bar. Before
  Claude's first reply the bar shows Claude Code's own estimate; after it,
  the measured fill.
- **If the panel is shorter than the board**, scroll its body with the mouse
  wheel.

---

## 6. Your task.md on the board

If your repository keeps a task list in a markdown file, the `todo`
block shows it in the panel, beside the board's own tasks. It's found when it's called `task.md`, `tasks.md` or
`todo.md` (any capitals), at the repo's root or in `docs/`.

Say `TASKS.md` reads:

```markdown
# Sprint

## P0 — launch
- [ ] Fix the signup crash
- [ ] Rate-limit the login API

## P1 — polish
- [ ] Empty states for the inbox
- [ ] Tidy the settings page
- [x] Favicon
- [ ] P2 Animate the sidebar

## Later
- [ ] Dark mode
- [ ] A weekly summary email
```

The panel shows one line:

```
 ▸ From TASKS.md · 7 open · 2 P0
```

Click `From TASKS.md` to see what's left. The heading names the file it read.
Checked-off items stay in the file and out of the panel.

### Priorities

When the file has priorities, a button beside the open list turns through them, the way
the effort button turns through levels. It starts on the most urgent. Each
press shows the next tier, then `all`, then round again. With six items or
fewer there is nothing to filter, so they all show and there is no button:

```
 ▾ From TASKS.md · 2 of 7 open   P0

   Fix the signup crash                     start
   Rate-limit the login API                 start
```

```
 ▾ From TASKS.md · 7 open   all

   P0  Fix the signup crash                 start
   P0  Rate-limit the login API             start
   P1  Empty states for the inbox           start
   P1  Tidy the settings page               start
   P2  Animate the sidebar                  start
   –   Dark mode                            start
   –   A weekly summary email               start
```

**start** puts the words for Claude in your prompt box: `Add to the board and
start: Fix the signup crash (from TASKS.md)`. Press Enter to send them. Once
it's on the board it leaves this list, and a line under the list counts what
went: `2 on the board · 1 done`. The file itself is never changed.

In `all`, every row shows its own priority, so each line is one task. Items
with no priority come last, marked with a dash.

In a real session, with a longer `TASKS.md` whose items carry tags (`#bug`),
it looks like this. Each tag shows in its own column, and the `all tags`
button beside the priority turns through them to show one kind:

<table>
  <tr>
    <td valign="top"><img src="taskfile-p0.png" alt="The task file open at P0, 3 of 9 open, with the P0 and all tags buttons beside it: the three P0 items, each with its kind (bug in red, feature in pink, chore in grey) and start in blue" width="380"/></td>
    <td valign="top"><img src="taskfile-all.png" alt="The task file turned to all: each open item with its priority and kind, P0 first, then P1, P2, and items without a priority marked with a dash, each with start in blue" width="380"/></td>
  </tr>
  <tr>
    <td align="center"><code>P0</code>: the most urgent tier</td>
    <td align="center"><code>all</code>: every item, by priority</td>
  </tr>
</table>

Priority is read wherever your file keeps it:

| Where | Looks like | Applies to |
|---|---|---|
| a heading | `## P0 — launch` or `## Sync (P1)` | every item under it |
| an item | `- [ ] P2 Animate the sidebar` | that item, over its heading |
| a table | a `Priority` column beside a `Task` column | that row |

A table row counts as done when its `Status` says done, complete or ✅.
Struck-through items (`~~old plan~~`) count as done too. Once a file checks
anything off, its plain bullets are read as notes, not tasks.

### From the shell

```bash
board taskfile
```

```
TASKS.md
[ ] P0 Fix the signup crash
[ ] P0 Rate-limit the login API
[ ] P1 Empty states for the inbox
[ ] P1 Tidy the settings page
[x] P1 Favicon
[ ] P2 Animate the sidebar
[ ] Dark mode
[ ] A weekly summary email
```

Once items are on the board, each says its task, `(T-004)` or `(T-004, done)`,
and the last line counts them.

### It's read-only

The board shows your task file but never writes it, and its items can't be
claimed until they are on the board. Press **start** beside one in the panel, **+** on the page, or add it yourself:

```bash
board add --todo "signup crash" --accept "signing up with a new email lands on /welcome"
```

`--todo` finds the one item that says those words and brings its priority and
kind along. Added by mistake? `board remove T-004` takes it back, until
someone starts it.

---

## 7. Adding Codex or any other agent

Anything with a shell can share the board: Codex, OpenCode, a script, you.
Codex needs no name: the board names each Codex thread by when it joined,
`codex 1`, then `codex 2`. Anything else gives each session its own name
(`export BOARD_AGENT=opencode`). Then put the protocol in its instructions
(`AGENTS.md`):

> Use the `board` CLI to coordinate. Claim a task before working on it
> (`board claim T-001`). Note progress (`board note T-001 "..."`). Record
> checks that pass (`board check T-001 "npm test"`). If you stop
> without finishing, release it with a handoff (`board release T-001
> --handoff "done X; left Y; see Z"`). Finish with `board done T-001 --note
> "how you verified it"`. Never touch a task another agent holds.

A CLI agent has no automatic heartbeat. Its notes renew its lease, or it can
run `board heartbeat` on long work.

For scripts, add `--json` to any command for data instead of sentences.
`board view` prints every task and live agent as JSON in one call. Exit
codes: 2 usage, 3 board busy, 4 no such task, 5 not yours, 6 held by another
agent, 7 name in use.

---

## 8. Making the board yours

The board is built from blocks: the task groups, your task file, the model,
the limits. Everything you've seen so far is the default set. You decide which
blocks show, in what order, and you can add your own. In Claude Code, the
mod's settings are under `/config`.

### Choose what shows

Two settings list the display's blocks, in order:

| Setting | Default | Also available |
|---|---|---|
| Line blocks | `summary,board` | `model`, `effort`, `usage`, `compact`, `clock`, `pixel-clock`, `timer`, `weather`, `context` |
| Panel blocks | `work,project,todo,compact,usage` | `agents`, `pixel-clock`, `timer`, `model`, `effort`, `clock`, `context`, and `access` once you've added it |

The line's order is its order of importance: when the line is short, the
last blocks go first, while `edit` and `modBOARD` stay to the end. `model` and
`effort` are off, since Claude Code shows both already; with them on, clicking
one steps through the **Models to switch between** or **Effort levels to
switch between** setting.

For the panel there's a quicker way: click **edit** on the line. The panel
turns to a list with three tabs. On **Blocks**, a click ticks a block on or off;
the groups below, `▸ Project` and `▸ Limits`, name what's on in them, and open or fold with a click. A block
you tick goes to its usual place, Tasks on top; one that isn't in a new panel
goes last. All but Tasks and Limits are on the page too: on or off in
one is on or off in both.
On **Order**, the ticked blocks are numbered in the board's order, and **▲**
and **▼** move one a place. Each click is saved as it's made, and the right
of the tabs says what changed there for a few seconds (`saved · Agents on, here and on the page`, `saved · order changed`). On **Look**, or with
`/board look`, click one of three sets of colours; the page follows too.
Click **‹ back to the board**, at the top, to see the board.

<table>
  <tr>
    <td><img src="blocks-list.png" alt="The Blocks tab, beside Order and Look, under ‹ back to the board in blue: Tasks, From task.md and Clock with an orange tick, Timer and Agents unticked in grey; below them Project, open, with Branch, Git Changes and CI ticked, and Limits · Plan, Context, folded; saved · Clock on, here and on the page in grey at the right of the tabs"/></td>
    <td><img src="blocks-order.png" alt="The Order tab, between Blocks and Look, under ‹ back to the board in blue: the ticked blocks numbered 1 to 5, Clock, Tasks, From task.md, Project and Limits, Clock just moved to the top and lit in orange, each row with ▲ and ▼, the first row's ▲ and the last row's ▼ in grey, and saved · order changed in grey"/></td>
  </tr>
  <tr>
    <td align="center">Blocks</td>
    <td align="center">Order</td>
  </tr>
</table>

### Clock, weather and an alarm

Tick **Clock** and the panel gets a big clock under a `▾ Clock` heading,
the weather and the next alarm beside it:

<img src="pane-clock.png" width="604" alt="The panel: modBOARD · claude 1, then ✓ All clear and what it checked, then the clock under a Clock heading: 09:41 in large orange digits, and beside it ☁ 24° Bengaluru, Partly cloudy · High 27°, and the next alarm, ⏰ 18:00 · check the deploy, with clear in blue beside it; then Tasks, with one in progress, held by claude 2 for 12 m"/>

- **Weather.** Ticking the clock asks once where you are: your city from
  your IP, a city you type, or not now. Nothing is sent before you answer.
  If there's more than one place by that name, type the region too:
  `Springfield, Illinois`.
  Press **set city**, or the city's name, to be asked again; `/board location`
  does the same. Or set **Weather location** in `/config`.
- **An alarm of your own**: press **set alarm** beside the clock (and **clear**
  once it's set), or type it:
  `/board alarm 7:30` rings once, at the next
  7:30; `/board alarm 7:30 daily` (or `weekdays`, `mon-fri`) repeats.
  `/board alarm` lists them, `/board alarm off` clears them. Or ask Claude: "remind me at 6pm to
  check the deploy" rings once, with that note, and "turn off the alarm"
  clears them.
- **When important work is done**: `board add "Ship release" --ring`, or
  `board ring T-004` for a task already on the board. When it turns done,
  whoever finishes it, the clock chimes and shows `⏰ T-004 done · Ship release`.

The alarms are yours, not one project's: every Claude Code session with the
mod and every open board knows them. One sounds where you are, in the
chat you have selected or last typed in (or the page you last clicked);
the others show it quietly on the clock, and **stop** in any one stops it in
all.

### A timer

Tick **Timer** for the one timer every board shares. Press **5**, **15**
or **25 min** and it starts; **other** asks how many minutes.
With the clock ticked too, the timer sits inside Clock, and while it runs the
big digits count it down.
While it runs, the line shows `⏱ 14:52` and there is only **stop**; once it's up,
the line says `⏱ 25 min up` and **clear** puts it away. To say what it's for,
`/board timer 40 the build`, or ask Claude ("set a 40 min timer for the
build"). The page and the
apps show the same timer, and when it runs out it rings once, on the first
display that watched it run down.

### Your own blocks, no code

**Your own blocks** maps a name to a shell command. Every 30 seconds the
command runs, and the block shows the first line it prints:

```json
{
  "ci": "gh run list -L1 --json conclusion -q '.[0].conclusion'",
  "branch": "git branch --show-current"
}
```

With them set, the panel shows them under one **Project** heading, with
nothing to tick, a success in green and a failure in red:

```
 ▾ Project

   ci       success
   branch   main
```

For the line, add the names to the Line blocks setting, like a built-in block:

```
summary,ci,branch,board
```

The line now reads `ci success` and `branch main` beside the work. A name is
lowercase letters, digits and dashes, up to 16 characters, and can't be a
built-in block's name.

A command that fails keeps its last good result. Under Project, a result
older than 5 minutes says its age (`12 min ago`); once the command has failed
for 5 minutes, it says `not updating since 14:02` in yellow. The `stale`
setting changes the 5 minutes.

This setting lives in your user config, never the project's, so opening
someone else's repo can't make your session run its commands.

### A block in every app: what your agents may do

The setting above is for Claude Code. `board blocks add` puts a command's
first line in every app, the page included. A useful one is **Access**, which
shows what each agent on this machine may do without asking you.

**It needs [allowctl](https://github.com/Magithar/allowctl)**, a separate tool
you [install yourself](https://github.com/Magithar/allowctl#install), version
0.1.0 or newer. With it installed, in your own terminal:

```bash
board blocks add access --run "allowctl status --line --card" --title Access
```

It says what it will run and asks you to type `yes`. On the page, each
problem is one sentence with its fix, such as `Codex still trusts 380 folders
that are gone`; press a row for the facts. The panel and `board blocks` show
the problems and fixes too. `board blocks off access` hides it. The reference covers
[what the card says](REFERENCE.md#access-what-your-agents-may-do-without-asking).

For blocks in code, or a storage block that keeps the board somewhere other
than a folder, see [Make your own block](REFERENCE.md#make-your-own-block).

---

## 9. When something looks wrong

| You see | Why | Do |
|---|---|---|
| `who are you? pass --as <agent>` | no name | `export BOARD_AGENT=yourname` |
| `already claimed by X until 17:33` | another agent holds it | pick another task; it comes back if X stops |
| `T-001 is not claimed by <your name>` | you're noting, releasing or finishing a task you don't hold | `board claim` it first |
| `done needs --note` | done means verified | say how you checked it |
| a session named `frontend-2` | `frontend` is live in another session | give each session its own name |
| no task file line in the panel | no `task.md`, `tasks.md` or `todo.md` at the root or in `docs/` | check the name and place |
| no priority button | the task file has no `P0`–`P9` | add priorities to headings or items |
| a block of your own shows nothing | its command failed or printed nothing | run the command in a shell from the repo |
| a block of your own says `timed out` | its command ran for over 10 seconds, and was stopped with everything it started | make it quicker, or have it print a result saved earlier |
| `your settings file can't be read`, or every block is gone | a mistake in `settings.json`; nothing was saved over | fix the file the message names (any `board blocks on <id>` says what's wrong) |
| Access says `needs allowctl` or `needs a newer allowctl` | allowctl isn't installed or isn't on your `PATH`, or is too old for the card | [install it](https://github.com/Magithar/allowctl#install), then open a new terminal and restart the board |
| a toast says a block was skipped | its name is invalid or a built-in's | rename it in **Your own blocks** |
| the board seems out of step | | `board doctor` checks the ledger against the state |

`board where` prints which folder holds the board. `board doctor` should end
with `ok: the ledger and the state agree`.

That's everything. The [reference](REFERENCE.md) covers every setting and block,
and [CHANGELOG](../CHANGELOG.md) what changed in each version.

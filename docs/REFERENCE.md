# modBOARD reference

Every part of the board, every setting and every block. New here? Start with
the [README](../README.md), or the [tutorial](TUTORIAL.md), which takes about
fifteen minutes.

**Contents**

- [What you see](#what-you-see): [the page](#the-page), [the line](#the-line-above-the-prompt), [the panel](#the-panel), [your task.md](#your-taskmd)
- [Settings](#settings): [what shows where](#what-shows-where), [looks](#look), [clock, weather and alarm](#pixel-clock-weather-and-alarm), [model and effort](#model-and-effort), [environment](#environment)
- [Ready-made blocks](#ready-made-blocks)
- [Make your own block](#make-your-own-block), and [Access](#access-what-your-agents-may-do-without-asking)
- [Commands](#commands), exit codes and Claude Code's tools
- [How it works](#how-it-works)
- [Testing](#testing) and [known limitations](#known-limitations)

---

## What you see

It's one board, drawn to fit where you are:

- **The page**, in your browser and beside the chat in the other apps.
- **The line**, above the prompt in Claude Code.
- **The panel**, which `/board` opens beside your work in Claude Code.

All are made of blocks you choose in [Settings](#settings). With the default
blocks, the line and the panel show only what needs you, and everything else
waits until you ask.

### The page

In Claude Code, press **open in browser ›** at the top of the panel. In a
terminal:

```bash
board open
```

The board in your own browser, updated the moment it changes: who's on what,
the blocks you turned on, and buttons that act for you (`BOARD_AGENT`, else
`human`): **Add task**, beside the Tasks title, **Take it** in an opened task to do it yourself, then **Put back**,
or **Done**, which asks how you checked it. **Done** lists the last five finished, and
**Show more** the newest 55. Until an agent has worked on the
board, it also has the words that put one to work, with **Copy**. Until one has
picked up a handoff, **Needs you** has the words for that. It's the same page the apps draw.

![The page: Needs you with two tasks stopped partway, the first with what to tell your agent and Copy; Tasks with Add task beside its title, four in progress, yours with Done and Put back, two unfinished handoffs, each with where, path, files and Take it, and Ready with one task opened to Take it and Remove; Clock, Weather and Timer beside it; From task.md under it, with its priorities and kinds to pick from, a + beside each item, and a count of those on the board](page-wide.png)

- **Nothing to stop.** `board open` opens the page already running for this
  project, or starts one, which stops by itself 10 minutes after you close the
  page. `board serve` runs one in your terminal until you press Ctrl-C.
- **This machine only.** It listens on `127.0.0.1`, and refuses a request
  whose Host isn't this machine.
- **Only its own page can press the buttons.** Each run makes a secret token
  that only the page it serves carries; a request without it, from another
  site, or not JSON is refused. Every press is then checked like any other
  claim, note, release or done.
- **Edit** (top right) has two tabs. **Blocks** lists every block: tap what
  shows. **Look** picks the [colours](#look). To move a
  block, drag it on the board itself; to make one wider or narrower, drag
  its edge: the right one, or the left on a card in the last column (double-click
  the edge for its usual width). Each change is
  saved to your settings, so every app shows the same. It's the same on the board in Codex, Claude Desktop
  and Antigravity. It can switch your own blocks on or off, never add one.
- **☀ / ☾** (top right) switches light and dark, and remembers it. In
  Antigravity's panel the board follows Antigravity's own theme instead.
- **If the board can't be reached**, an orange **Offline** sign appears by
  the logo, with what went wrong, when it last updated and a **Retry now**
  button. It keeps retrying by itself.
- `--port 4477` picks the port, `--dir <project>` the project, and
  `--read-only` turns the buttons off. Ctrl-C stops it.

Pressing **Edit** opens the list of every block, grouped as the board
groups them. Each tap is saved as it's made and shows at once, here and in
every other app; tap again to undo it. **Done** or **Esc** closes the list.

<img src="page-blocks.png" width="720" alt="The Edit sheet over the page, on its Blocks tab beside Look: From task.md ticked under Work, Agents not; Branch and CI ticked under Project, with Git Changes, Pull Requests and Tests not; Limits ticked under Agents, Context and Access not; Clock and Weather ticked under Time, Timer not; Done at the top right"/>

### The line above the prompt

In Claude Code:

<p align="center">
  <img width="720" src="band.png" alt="The line above the prompt: ● 1 needs you in yellow · 3 ready · 1 in progress in green, and at the right end edit in orange and modBOARD in green, beside Claude Code's [-]"/>
  <br/><em>The line in Claude Code in a terminal.</em>
</p>

| Part | What it means | Click it to |
|---|---|---|
| `● 1 needs you` | how many things need you, as **Needs you** in the panel counts them: agents that can do something risky without asking, a failed CI run, work someone stopped partway. Yellow, or red when one is urgent. Not there when nothing does | open the panel, which starts with them; click again to close it |
| `3 ready · 1 in progress` | tasks anyone can claim now, and tasks being worked on (in green). A task waiting on another isn't counted | |
| `edit` | in orange: what the board shows | open the panel at the list of blocks; click again to close it |
| `modBOARD` | the board | open or close the panel |

With nothing to say, the counts go and the rest stays, so `modBOARD` is
always there to press. It never wraps: in a
narrow window the last parts drop off first.

**Want the model and effort there too?** Claude Code shows both already, so they
are off. Set `band` to `summary,model,effort,board`, and a click on either
switches to the next one.

**Don't want the line?** Empty the `band` setting (*Line blocks* in the mod's
settings), or hide it for now with Claude Code's own `[-]`. `/board` still
opens the panel.

<details>
<summary><b>How the line fits a narrow window</b></summary>

<br/>

```
 61 cols   ● 1 needs you · 3 ready · 1 in progress   edit   modBOARD
 54 cols   ● 1 needs you · 3 ready · 1 in progress   modBOARD
 43 cols   ● 1 needs you · 3 ready · 1 in progress
 17 cols   ● 1 needs you
```

`needs you` outlasts everything else. A claim gone idle isn't counted in it,
since its lease frees it on its own; the panel marks it `idle`. The line stays
clear of Claude Code's own `[-]` at its right end.

</details>

### The panel

`/board` opens it, or **modBOARD** on the line. In the Claude desktop app's
Code tab it's in the side panel's **Plugin** tab. There, **open in browser ›** opens the page in the
app's own browser, and says so if its tab is behind the panel.

<p align="center">
  <img width="640" src="pane-board.png" alt="The panel as it opens: modBOARD · claude 1, with open in browser › in blue at the right end, then Needs you with the two tasks stopped partway, each with who stopped, in yellow, and pick up, in blue; then the ▾ Tasks heading, its groups indented under it; In progress with each task's kind (feature in soft pink, review in soft violet) and an idle codex 1 row in yellow; Unfinished with ▾ Ghost task: settings screen in bold, opened to its handoff points and where, path, files and check, and ▸ Fix login redirect, a bug, folded; Ready and Done folded; then the task file and Limits, a line each"/>
  <br/><em>The panel in Claude Code in a terminal, with one handoff opened.</em>
</p>

<table>
  <tr>
    <td width="50%"><img src="pane-done.png" alt="Done opened, listing each task's kind and who finished it, you in bold, then … 1 more in blue, and the task file opened at P0, showing its most urgent items"/></td>
    <td width="50%"><img src="pane-all.png" alt="Ready opened, each task with its kind, the task file turned to all with each item's priority, and Limits folded to its figures"/></td>
  </tr>
  <tr>
    <td align="center">Done and From task.md opened</td>
    <td align="center">Ready, every priority, Limits folded</td>
  </tr>
</table>

| Section | What it shows |
|---|---|
| **Tasks** | the heading over every task group. Click it to fold them all away; it then shows the totals (`3 in progress · 5 ready · 21 done`) |
| **In progress** | who is on what, and for how long (`claude 4 · 12 m`), or **you** for a task you took yourself. The panel's title says which name is this chat's. `codex 1 · idle` in yellow: no note or heartbeat for most of its claim's time |
| **Unfinished** | work stopped partway, each folded to its title. Press the title for the handoff as points, then `where` (branch and commit), `path` (the worktree; press it to put a `cd` to it on the clipboard), `files` (what the work changed) and `check` (the last check that passed). Press it again to fold these away |
| **Ready** | what anyone can claim now. **start** beside one, or **pick up** beside unfinished work, writes `Start T-009: Add export to CSV` in the prompt box, after anything you've typed: press Enter and Claude takes it. Until an agent has worked on the board, the words that put one to work are under the groups: press them the same way |
| **Waiting** | what can't start yet, each with the task it waits on |
| **Done** | the last five finished, who finished each and how long ago; **… 30 more** opens the rest, 50 at a time, and **show less** goes back to five |
| **From task.md** | what's left in [your task.md](#your-taskmd), if the project has one |
| **Limits** | the context window (with a `compact` button) and the 5-hour and weekly limits. One line with the figures, which opens once one passes 70%; folded after that, it says when that limit resets. A limit that has reset shows no figure until your next message |
| **Project** | is the code OK: CI and uncommitted changes, when there's something to say, plus the blocks you turn on and your own. One line (`CI passed · 3 changes · 1 PR to review`) until you choose a block for it. Green and red are the result's alone, and yellow is what needs you |

- **Every heading is a button.** Click to open or close it. In progress and
  Unfinished start open, because they need you; a handoff opens from its title.
- **Bold means it opens**: the headings, and the title of a task with a
  handoff (`▸ Add password reset`), which shows or hides it. Other titles
  are plain.
- **Colour only when something needs you**: yellow for unfinished or idle work
  and for a limit past 70%; red for a limit past 90%. The exceptions are a
  task's kind, in soft pink, red or violet, quieter than the yellow, and what
  you press to fix something, always in the same blue.
- If the board stops answering, a red `board not updating: …` line says so at
  the top until it answers again. If the session's project folder was
  deleted, it says that instead.

### Your task.md

If your project has a `task.md`, `tasks.md` or `todo.md` (upper or lower case) at its
root or in `docs/`, the panel shows what's left in it under **From task.md**, named after the file it read.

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

- **Click `From task.md`** to open it. Each click reads the file again.
- **Open the list, then click the priority** (`P0`) to step through the tiers the file has, then
  `all`, then round again.
- **start** writes `Add to the board and start: Fix the signup crash (from TASKS.md)` in the
  prompt box: press Enter and Claude takes it. An item already on the board under the same
  words leaves the list: a line under it counts them, **7 on the board · 1 done**.
- **+**, beside an item on the page, puts an item on the board as a task any agent can claim, with its
  priority and kind as labels (`P0`, `kind=bug`). The row turns grey for a few seconds, with
  **Undo**, then leaves the list for the count under it, **7 on the board · 1 done**. The task
  itself is in Tasks; `board taskfile` lists each item with its task's ID. Your file is never changed, so tick the item off there yourself. The labels don't set the order:
  `board claim --next` still takes the lowest ID first.
- **Undo**, in the row, or in the message after **+ Add task**, takes the task back. After that, open the
  task in **Tasks** (press its row), then **Remove**; an item from task.md returns to its
  list. A task that can't be removed has no Remove. In a terminal, `board remove T-042` does the
  same, or says why it can't. All of these work only while nobody has started the task: never
  claimed, no notes, and nothing waiting on it. One you took by mistake and put back still counts. An agent can remove only what it added.
- **Agents** can do the same when you ask them to work through your task.md: `board taskfile` lists the
  items, with the ID of each one on the board, and `board add --todo "signup crash"` adds the one
  item that says so. One already on the board isn't added twice.
- **Priorities** are read from a heading (`## P0 — launch`, `## Sync (P1)`),
  an item (`- [ ] P2 Benchmarks`, which wins over its heading), or a table with
  a Priority column.
- **Kinds** come from a tag at the end of an item (`- [ ] Login loops #bug`)
  or a Kind column in a table, and show in a column before the item. In
  the panel, the button beside the priority (`all tags`) turns through the kinds
  to show one. On the page, a pill for each kind the picked priority has filters the list, and
  priority is a control you click, drag or swipe across. With six items or fewer there is nothing to
  filter, so the page and the panel show only the items.
- **Only what's left shows.** Checked-off items, struck-through items
  (`~~old~~`) and done table rows stay out of the list.
- **It's read-only.** The board never writes the file: check an item off there
  yourself. Its items can't be claimed until they are on the board, by **start**, **+** or `board add --todo`.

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
- `board taskfile` prints the whole list, with the ID of each item on the board, which of those are
  **done**, and how many there are; `--json` gives it as data.

</details>

### Kinds and labels

In the panel and on the page, a kind shows by its value alone, in a
column after the ID:
`feature` in soft pink, `bug` in soft red, `review` in soft violet, any other
kind in grey.
The column is only there in a group where some task has a kind. Other labels
follow the title, in grey.
`board list` and the tools keep the full `kind=bug`, since agents filter by it.

---

## Settings

Open the plugin's settings with `/config`.

### What shows where

The line and the panel are each a list of display blocks, in order:

```
band: summary,board                     (the default)
pane: work,project,todo,compact,usage   (the default)
```

| Block | the line | the panel | Shows |
|---|:-:|:-:|---|
| `summary` | ✓ | | how many things need you, then what's ready and in progress |
| `board` | ✓ | | the `edit` and `modBOARD` buttons |
| `work` | | ✓ | who's doing what, under a `▾ Tasks` heading that folds like Limits, to its totals: In progress, Unfinished, Ready, Waiting and Done. Listed as **Tasks** on the Blocks and Order tabs |
| `todo` | | ✓ | your task.md, under From task.md |
| `project` | | ✓ | where the project stands, under a Project heading: the ready-made blocks you turned on and your command blocks, each with its age, or `not updating` when its command keeps failing (`checks` still works as its old name) |
| `access` | | ✓ | [what your agents may do without asking](#access-what-your-agents-may-do-without-asking), and what to fix; listed once you've added it |
| `compact` | ✓ | ✓ | the context window as a bar, and a button that compacts the conversation. Listed as **Context**, under Limits |
| `usage` | ✓ | ✓ | the 5-hour limit as a bar (on the line, only once it passes 50%), and the weekly one. Listed as **Plan**, under Limits |
| `model` | ✓ | ✓ | the model; click to switch |
| `effort` | ✓ | ✓ | the effort level; click to step through |
| `clock` | ✓ | ✓ | the time |
| `pixel-clock` | ✓ | ✓ | the time in large pixel digits, the weather beside it, and the alarm |
| `timer` | ✓ | ✓ | the timer every board shares: `⏱ 14:52` on the line; on the panel, the lengths to start, then stop or clear |
| `weather` | ✓ | | the temperature and conditions: `☀ 18°` |
| `context` | ✓ | ✓ | context fill and the session's cost, as text |
| `agents` | | ✓ | which agents are connected, and when a quiet one was last seen, one a line as on the page: `● claude 1 (this chat)`, `○ codex 1 seen 4 m ago` |

`work` and `todo` were called `tasks` and `taskfile` before 0.6.3; the old
names still work.

At the top right of the panel, **open in browser ›** opens the board in your browser. It's there whichever
blocks you show; in a narrow panel it says `browser ›`.
Under it is what **needs you**: access to fix, a failed CI run, and work
an agent stopped partway. With nothing, it says `✓ All clear` and what it
checked (`checked Tasks, CI, Access`), once each has answered. The page has the
same, above its cards. It has no tick: it's always first.

Or click **edit** on the line: the panel turns to a list of the blocks it
can show. On **Blocks**, a click ticks one on or off; below them sit the
groups, `▸ Project` and `▸ Limits`, each with what's on in it beside it, which a click opens or folds. A block you tick
goes to its usual place, Tasks on top; one that isn't in a new panel goes last.
On **Order**, the
ticked blocks are numbered in the board's order, and **▲** and **▼** move one
a place (grey where there's no room to move). Each click is saved as it's
made; at the right of the tabs, in grey, is what changed on that tab, for a few
seconds: `saved · Agents on, here and on the page` or `saved · order changed`. **‹ back to the
board**, at the top of the list, shows the board again, as `modBOARD` on the line does. The choice is kept between sessions, until `pane` is changed in
`/config`.

**Agents, Timer, Clock and From task.md are the page's too** (in `pane`: `agents`, `timer`,
`pixel-clock` and `todo`), as are Access and the blocks under Project: on or off in the panel, on the page
or with `board blocks on|off`, it's on or off in all of them. The order and each card's size
stay each one's own, and so do Tasks and the Limits bars. The first time, what the page has on is added
to the panel and nothing is taken away.

<table>
  <tr>
    <td width="50%"><img src="blocks-list.png" alt="The Blocks tab, beside Order and Look, under ‹ back to the board in blue: Tasks, From task.md and Clock with an orange tick, Timer and Agents unticked in grey; below them Project, open, with Branch, Git Changes and CI ticked, and Limits · Plan, Context, folded; saved · Clock on, here and on the page in grey at the right of the tabs"/></td>
    <td width="50%"><img src="blocks-order.png" alt="The Order tab, between Blocks and Look, under ‹ back to the board in blue: the ticked blocks numbered 1 to 5, Clock, Tasks, From task.md, Project and Limits, Clock just moved to the top and lit in orange, each row with ▲ and ▼, the first row's ▲ and the last row's ▼ in grey, and saved · order changed in grey"/></td>
  </tr>
  <tr>
    <td align="center">Blocks: tick what the board shows</td>
    <td align="center">Order: move a block with ▲ ▼</td>
  </tr>
</table>

In a narrow window, the line's last blocks drop first, so put what matters
most first. To show something not in this list, [make your own
block](#make-your-own-block).

### Look

Three looks. One tap puts one on, and every display follows: the line, the panel,
and the board in your browser and other apps.

| Look | What it is |
|---|---|
| **Classic** | the colours you know: green, yellow, red. How modBOARD comes |
| **Mono** | grey until something needs you |
| **Clear** | made for colour blindness: done, unfinished and failed stay apart in every kind |

On the page, press **Edit**, then **Look**. In Claude Code, type `/board look`,
or click **edit** on the line and then **Look**. In both, a small preview under
the looks shows the one you pressed. The logo keeps its colours in all three.

For one exact colour, use a terminal: `board colours bug orange`, or a hex such
as `#ff8800`. `board colours` lists what each is now, and `board colours
classic` puts everything back.

### Pixel clock, weather and alarm

Tick **Clock** on the list of blocks, or name `pixel-clock` in `pane`. It sits under
a `▾ Clock` heading, which folds to one line (`▸ Clock · 13:46 · ☀ 31° · ⏰ 14:00`).

<img src="pane-clock.png" width="604" alt="The panel: modBOARD · claude 1, then ✓ All clear and what it checked, then the clock under a Clock heading: 09:41 in large orange digits, and beside it ☁ 24° Bengaluru, Partly cloudy · High 27°, and the next alarm, ⏰ 18:00 · check the deploy, with clear in blue beside it; then Tasks, with one in progress, held by claude 2 for 12 m"/>

Ringing, the digits turn yellow and the alarm's line says why, with **stop**
beside it:

<img src="clock-ringing.png" width="604" alt="The clock ringing: 14:02 in yellow digits, and ⏰ T-004 done · Ship release in bold yellow with stop in green beside it"/>

With no alarm set, press **set alarm** there: in 30 minutes, in 1 hour, or a
time you type (`6:45pm`, or `7:30 daily` to repeat). With one set, **clear**
beside it clears it on every display, a repeating one for good; any others
stay, and the next takes its place. In the desktop app the
digits are one solid image.

Tick **Timer** too and it moves inside Clock. While it runs, the big digits
count it down, with the time beside them:

```
▾ Clock

  14:52     the build · 25 min  stop
            20:53 now · ☁ 27°
```

A ringing alarm takes the digits back, and the timer waits in its row.

On the line it shows the time plainly, and the next alarm: `09:41  ⏰ 07:30`.

| Setting | Default | What it is |
|---|---|---|
| `location` | empty | a city (`Bengaluru`) or `latitude,longitude` for the weather; empty, modboard asks |
| `units` | `celsius` | `celsius` or `fahrenheit` |
| `alarm` | empty | times to ring at, comma-separated: `07:30, 6:45pm` |

- **Where you are**: tick **Clock** in the panel, and modboard asks
  once: *Use my location (from my IP)*, *Not now*, or type your city under
  **Other**. Esc or *Not now* means no weather, and it doesn't ask again; the
  clock has **set city** instead. Press that, or the city's name once there is
  one, and it asks again; so does `/board location`, or ask Claude to add a location for the weather (it calls
  `board_location`). Your answer is kept between sessions;
  `location` in `/config`, when set, wins over it. *Use my location* sends
  your IP to [ipapi.co](https://ipapi.co) once, for its city, and keeps that.
- **Weather** comes from [Open-Meteo](https://open-meteo.com), which needs no
  key, through Claude Code's own fetch, so it follows your organization's
  network policy. Nothing is sent until there's a location, and only that
  location is sent. It's read every 15 minutes; offline, the last reading
  stays, and once it is 20 minutes old turns grey and says its age
  (`read 40 min ago`); and it's tried again every minute. Clear is `☀`
  by day and `☾` at night.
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
- **Timer.** Tick **Timer** for the board's one timer (inside Clock
  when that is on too): press **5**, **15**
  or **25 min** and it starts; **other** asks how many minutes, 1 to 600. While
  it runs there is only **stop**, and once it's up only **clear**. The line shows
  `⏱ 14:52`, then `⏱ 25 min up`. To say what it's for, `/board timer 40 the build`, or ask
  Claude ("set a 40 min timer for the build"): it uses `board_timer`.
  `/board timer off` stops it. It is the same timer as the page's.

### Model and effort

Clicking the model or effort runs Claude Code's own `/model` or `/effort`, the
same as typing it. In the panel, the keys `m` and `e` do the same.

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
| `BOARD_LEASE_MS` | 15 minutes | how long an agent's claim lasts without a note or heartbeat |
| `BOARD_ARCHIVE_DAYS` | 14 | days after which a done task moves to the archive; `off` for never |
| `BOARD_PRESENCE_MS` | 3 minutes | how long a Claude session can be silent before its claims go back |

---

## Ready-made blocks

Until you choose, four of these are on: `ci`, `changes`, `todo` and `limits`,
each shown only when it has something to say. `ci` asks GitHub, through your own
`gh`, only in a repo whose origin is on GitHub; `board blocks off ci` stops it.

Twelve blocks you turn on with one tick, nothing to write: on the line's
**edit** list in Claude Code, **Edit** on the page, or `board blocks on <id>`
from any agent or a terminal. `board blocks` prints them for Codex, OpenCode
or a shell:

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
| `changes` | modified and untracked files, the board's own `.modboard/` left out | git |
| `ci` | the latest GitHub Actions run on this branch | git, gh |
| `prs` | your open pull requests and the ones waiting for your review | git, gh |
| `tests` | the last check an agent recorded with `board check`; it never runs your tests | nothing |
| `weather` | the weather where you set, from Open-Meteo: `☀ 24° clear · H 30° · Bengaluru` | `board weather <place>` |
| `clock` | the time where you are, ticking, with your alarms | nothing |
| `timer` | one countdown, the same on every board: 5, 15, 25 min, your own, or one an agent starts | nothing |
| `todo` | what is left in the project's own `task.md` (or `tasks.md`, `todo.md`), most urgent first | nothing |
| `limits` | your plan limits in Claude Code (with the mod), Codex and Antigravity, as bars, each as its agent last read them | nothing |
| `context` | how full each agent's conversation is: Claude Code sessions (with the mod) and Codex. With it on, the page's Limits card leaves context out | nothing |
| `live` | who is on the board: every Claude Code, Codex and Antigravity session, green while it checks in: to see that one is connected. Tasks says who is working, on each task. Listed as **Agents** | nothing |

In the panel, the first five show under **Project**. `clock`, `timer`, `todo`
and `live` are its **Clock**, **Timer**, **From task.md** and **Agents**: on or off in
one place is on or off in all. The other three are the page's own: the panel
has the weather beside its clock, and its own Limits.

**Weather.** `board weather Bengaluru` (or `board weather 12.97,77.59`, and
`--fahrenheit`) sets the place in your settings and turns the block on, in every
app at once. When more than one place has that name, the page asks which; the
terminal takes the likeliest, says which it is and names the others:
`board weather "Springfield, Illinois"` picks one.
`board weather off` turns it off. Nothing is sent anywhere until you name a
place: then the name goes once to Open-Meteo's geocoding, and after that only
the coordinates, to its forecast, every 15 minutes. If it can't be reached, the
last reading stays with its age, and it's tried again every minute. No key and
no account.
Your IP is used only if you ask with `board weather here`, which asks
`ipapi.co` once for your city.

**Alarms.** `board alarm 7:30` rings once, at the next 7:30, where you are:
the page or Claude Code chat you're using sounds it, the others show it
with **stop**, and one stop ends it everywhere. Add `--days daily` to repeat it,
or `--days mon-fri` (or `weekends`, `mon,wed,fri`) for only some days. `board alarm off [7:30]` clears them, and
the Clock block has the same as buttons, with a time picker and the days. An agent rings you with
`board alarm --note "deploy is green"` (now), `--at 18:00` or `--in 20`, or
the `board_alarm` tool: that one rings once, where you are. A task
added with `--ring` rings when it is done. Kept in `alarms.json` beside your
settings.

**Timer.** `board timer 25` starts the one timer every board
shows (`--note "the build"` says what for), `board timer`
says how it stands, and `board timer off` stops it. Agents use the
`board_timer` tool. When it runs out it rings once, on the first open
display that watched it run down, not on every one; every display then says
`25 min up` until cleared, for up to an hour. Kept in `alarms.json` too.

On the page, its card shows only what you can do now: 5, 15 or 25 min to start
one, or **Other** for any length up to 600; then the countdown and **Stop**; then
`25 min up` and **Clear**.

**Network.** A block that needs the network names the hosts it reaches, and
gets only a guarded fetch: HTTPS, to those hosts, on the usual port, with no
redirects. `board blocks --all` shows what each reaches (weather:
`api.open-meteo.com`, `geocoding-api.open-meteo.com`). `board blocks network
off` stops every block's network at once (they say `network off for blocks`);
`board blocks network on` brings it back. Blocks of your own are shell
commands you wrote and run with your access, so this doesn't limit them.

**Clock and timer** are drawn by each display itself, in
your own time zone. The timer is one for every display: started on any board
page, in the Claude Code mod or by an agent, it counts down on all of them.

On the blocks list the groups sit below the single blocks, folded: `▸ Project`
holds these, `▸ Limits` the bars. Press a group's row to open or fold it. A
group has no tick of its own: it's on the panel while any row in it is ticked,
and with every row in `project` unticked, Claude Code runs none of them.

Which are on is yours, kept in `~/.config/modboard/settings.json`: a project
can't turn one on. Each runs in the folder it's shown for, so two sessions in
two repos never show each other's lines. A block that's off never runs, but for Access: once you have
allowctl, **Needs you** reads it until `board blocks off access`. Each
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

---

## Make your own block

modBOARD is built from blocks, and you can add your own. Pick the row that
matches what you want:

| I want to… | Make | You write |
|---|---|---|
| show a command's output in every app (Codex, Claude Desktop, Antigravity, the board in your browser, Claude Code) | [a block of your own](#a-block-of-your-own-every-app) | one command, no code |
| show a command's output (CI status, git branch…) | [a command block](#a-display-block-from-a-command-no-code) | two settings, no code |
| show something from the board, or react to a click | [a display block in code](#a-display-block-in-code) | one `.tsx` file |
| keep the board somewhere else (a database, a server) | [a storage block](#a-storage-block-an-adapter) | one `.mjs` file |

![How blocks work: the three ways to make your own, how a storage block (an adapter) is found, what the engine asks of it, where display blocks come from and how the line fits them on one line](blocks.png)

The diagram's source is plain text, [`docs/blocks.txt`](blocks.txt).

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
> [install steps](https://github.com/Magithar/allowctl#install). Any released
> version works (0.1.0 or newer). Without it, the block says what it needs
> and where to get it.

A block of your own with a card made for it. It answers one question: is there
anything here you should fix? allowctl reads the permissions of Claude Code,
Codex, OpenCode and Gemini CLI on this machine, and this command changes none
of them:

```bash
board blocks add access --run "allowctl status --line --card" --title Access
```

On the page, each problem is one sentence with its fix, the most serious
first:

```
Access                                       1 to fix

● Claude can run 3 risky commands without asking     ▸
  find, nohup and 1 other
  Fix: type /permissions in Claude Code

○ Codex still trusts 380 folders that are gone       ▸
  Fix: run allowctl tidy

✓ Gemini and OpenCode are fine                       ▸

                                   Checked by allowctl
```

- **The dot says when**: red for high risk (runs any command, no sandbox,
  settings allowctl can't make sense of), amber for fix soon, hollow for a
  minor issue. The title counts what is to fix, and the minor ones only when
  there is nothing to fix.
- **Press a row for the facts**: which commands, files, websites and connected
  tools that agent may use without asking, and whether hooks run commands of
  their own. allowctl doesn't check what a hook does.
- **`Fine` means allowctl found nothing to fix**, not that an agent is fully
  safe. Commands that only read (`ls`, `grep`) and opening websites are facts,
  not problems. Hover over `Checked by allowctl` for the agents it found but can't read.
- The page never changes a permission: you make the fix yourself. In the panel
  one press can, below.
- It names commands, websites and tools, never a full command or a path. Leave
  out `--card` for one line with no names, for a shared screen.
- In the panel, **Needs you** shows what to fix: why each command is a risk (three at
  most, then how many more) and the button. Access is one line under it,
  `Access · 1 to fix above · 1 minor`. Click it for the minor ones with their
  buttons, the agents with nothing to fix, and the ones allowctl can't check.

<p align="center">
  <img src="pane-access.png" width="604" alt="The panel: Needs you with Claude can run 3 risky commands without asking, then find, can also delete files; nohup, keeps running after the chat ends; 2, not a program, so probably a leftover; and Ask me first in blue. Under it Access, opened: 1 to fix above, 1 minor; Codex still trusts 380 folders that are gone, with Clean up in blue; Nothing to fix in Gemini and OpenCode; Checked by allowctl; It can't check Cursor or Windsurf"/>
</p>

- The panel (a block of its own, **Access** on the Blocks tab) and `board blocks`
  show the same problems and fixes. In the panel
  a fix can be pressed. **Ask me first**, where Claude can run risky commands,
  opens a box in the chat with each command and why it is a risk. Tick the ones
  Claude should ask you about; with a single command it just does it. It takes
  the free pass away with `allowctl revoke --ask`: Claude asks again from your next session, nothing is blocked, and **undo** beside it puts it back for
  5 minutes (`allowctl undo` does after that). It needs an allowctl that has
  `--ask`. **Clean up** makes Codex stop trusting folders that no longer exist
  (`allowctl tidy`), with the same **undo**. Other fixes open `/permissions` (the
  desktop app copies it) or Codex's `config.toml`. A row there opens to the facts that explain it, and with
  nothing to fix, Access is one line. Agents that ask the board through its tools get
  allowctl's one-line summary.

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

**2. Show it.** There's nothing to tick: with a command block set, the panel
shows the **Project** group, every command block under it, next to the
ready-made blocks you turned on. On the list, your blocks sit in the
`▸ Project` group, marked `your own · /config`. On the line, add the name to
the `band` setting, like a built-in block:

```
band: summary,ci,board
```

That's it. Every 30 seconds the command runs, and the block shows the first
line it prints, cut to 60 characters. On the line it reads `ci success`, or
just `success` when the line is short.

Under Project, each block says how it went and how fresh it is, yours first,
then the ready-made ones:

<img src="pane-checks.png" width="604" alt="The Project heading, open, a line for each block. Yours first: e2e, 1 failed, 41 passed · login, in red; deploy, live · v0.9.0 in green, then not updating since 14:02 in yellow. Then the ready-made ones: Branch, main; Changes, 3 modified, 1 untracked; CI, passed in green, 12 min ago; PRs, 2 open, 1 to review in yellow, #41 approved in green; Tests, passed in green, npm test, 4 min ago"/>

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
  has never succeeded shows nothing on the line, and says it fails under Project.
- The setting lives in your user config, not in the project, so opening
  someone else's repo can never make your session run its commands.

### A display block in code

For a block that reads the board itself, or reacts to a click. Claude Code mods
can't load code at runtime, so this lives in your copy of the mod: fork this
repo (or send a pull request if others would want it).

**1. Write the block** as a file in [`hooks/blocks/`](../hooks/blocks/). This one
shows how many tasks are yours:

```tsx
// hooks/blocks/mine.tsx
import { words, type Block } from './types'

export const mine: Block = {
  name: 'mine',

  // On the line: a list of forms, widest first. The line uses the widest
  // that fits, and drops the block when none do. null = show nothing.
  band: ({ ui: { Text }, tasks, who }) => {
    const n = tasks.filter(t => t.claim?.owner === who).length
    if (!n) return null
    return [words(Text, `${n} mine`), words(Text, `${n}`)]
  },

  // In the panel: one part of it, or null.
  pane: ({ ui: { Text }, tasks, who }) => (
    <Text>{tasks.filter(t => t.claim?.owner === who).length} tasks are mine</Text>
  ),
}
```

A block can have `band` (the line), `pane` (the panel), or both.

**2. Register it** in [`hooks/blocks/index.ts`](../hooks/blocks/index.ts):

```ts
import { mine } from './mine'

export const BLOCKS: Block[] = [summary, board, /* … */, mine]
```

**3. Turn it on** by adding `mine` to the `band` (the line) or `pane` (the panel) setting.

**4. Test it** with `claude plugin test .`.

What a block gets (the full shape is in [`types.tsx`](../hooks/blocks/types.tsx)):

- the tasks, the live agents, and who this session is
- plan usage and context fill, the model and effort, the time, the width
- your command blocks' output, and the project's task file
- `act`, for what a click can do: switch the model or effort, run `/compact`,
  open a group, the task file or the panel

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

Copy from [`examples/store-memory.mjs`](../examples/store-memory.mjs), a short,
complete block, or [`lib/store-file.mjs`](../lib/store-file.mjs), the built-in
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

## Commands

In your own terminal the board calls you `you`. An agent, a script and `--json` get
your name on the board, `human`, so no agent takes your task for its own.

`board help` lists them all, and `board help claim` explains one. The everyday
ones are in the [README](../README.md#everyday-use). These are the rest:

```bash
board heartbeat                           # renew all your claims; --lease 1h changes their length
board list --ready                        # only what can be claimed now; --label to filter
board release-all                         # free everything you hold
board whoami                              # the name the board gave you
board agents                              # which agents are connected, and when a quiet one was seen
board view                                # every task and live agent, as JSON (done tasks with their last note)
board blocks                              # the ready-made blocks you turned on, with their lines now
board blocks on ci                        # turn one on (off to turn it off); --all lists them all
board block add ./my-block.mjs            # install your own storage block (asks you first); list, remove
board run T-001 -- npm test               # run any command, keeping your claim alive however long it takes
board doctor                              # check the ledger against the state
board --version                           # which modboard this is
board taskfile                            # the project's task.md, and which items are on the board
board add --todo "signup crash"           # add that item, with its priority and kind
board remove T-001                        # take back a task nobody has started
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

**Claude Code** gets these tools: `board_list`, `board_show`, `board_add`, `board_remove`,
`board_claim`, `board_note`, `board_check`, `board_who`, `board_release`, `board_done`,
`board_alarm`, `board_alarm_off`, `board_timer`, `board_location` and `board_panel`
(opens the panel). Any tool call renews the session's claims.
`board_claim` with no id takes the next ready task; `board_add` takes `after`
and `labels`, and `board_done` takes `review`.

The CLI and the tools use the board's precise terms (claim, release, handoff,
lease), because agents act on them. The display uses plain words, so you can
read it without learning those terms.

---

## How it works

| | How it works |
|---|---|
| **Where the board lives** | `.modboard/`, beside the repo's git folder, so every worktree shares one board. `board setup` offers to add it to `.gitignore`. |
| **Old finished tasks** | Done more than 14 days ago, a task moves whole to `.modboard/archive.jsonl`; the board keeps a stub with its last note, so every write stays small. `board show` and `board who` still read all of it. `BOARD_ARCHIVE_DAYS` (or `archiveDays` in `config.json`) changes the 14; `off` keeps everything in `board.json`. |
| **One claim wins** | Each change takes a lock and replaces the board in one step, so exactly one claimant wins. Only the holder can note, release or finish a task. |
| **An agent's claim expires** | It lasts 15 minutes; a note or heartbeat renews it. A person's doesn't: one made with **Take it**, or at a terminal with no name set, is held until they finish or release it (`--lease 1h` gives it a time). An expired claim goes back to waiting. If its agent had recorded work (a note or a check), the board writes a handoff for it, so the task shows under Unfinished with the last place the work was seen, marked *last known, may be stale*. |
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
  that can see processes, such as the panel or you at a shell, uses
  `lsof` to find the Codex process from that file. If nothing outside the
  sandbox reads the board while Codex is alive, its claims wait out the
  lease.
- **A board made before the rename**, in `.agent-board/`, keeps working where
  it is.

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
- that the page draws allowctl's card, and takes nothing else for one
- that `board taskfile` reads each way a task file keeps items and priorities
- that a task is removed only while nobody has started it, and that only a person
  at a terminal is called `you`

**`claude plugin test .`** runs the mod's tests: the line and how it fits a
line, the panel's groups and what folds, handoff points and the where, path,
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
- **Updates take up to a second.** The board in the browser, the
  board inside Claude Desktop and Codex, and the Antigravity panel show a
  change within about half a second; the Claude Code mod within about a
  second. Inside an app the board asks it to wait for the next change (it
  can't be told), and falls back to checking every 5 seconds if the app
  won't hold that call. A board kept in a storage block has no file to
  watch, so every display checks it every few seconds.

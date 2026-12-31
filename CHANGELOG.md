# Changelog

All notable changes to modboard. Versions follow [semantic versioning](https://semver.org/).
modboard was called agent-board until 0.5.0.

## 0.18.0 — 2026-12-31

### Added

- **+, on each task.md item on the page**, puts it on the board as a task any
  agent can claim, with its priority and kind as labels. It leaves the list,
  and a line under it counts them: **7 on the board · 1 done**. Your file is
  never changed.
- **Undo, in the row or message after adding a task on the page**, and `board remove <id>`: take back
  a task nobody has started. Later, open the task for
  **Remove**. An agent can take back only what it added. The
  history keeps the removal, and the ID isn't used again.
- **A task on the page opens.** Press its row, marked with an arrow, for **Take it**
  (it was **I'll do it**) and **Remove**. The first Ready task starts open until
  you open or close one yourself. Yours has **Done** and **Put back** (it was
  **Release**); taken by mistake and put back, it can still be removed. To write
  a note on it, use `board note`. **you**
  stands out on it, beside the agents' names.
- **Agents can work from your task.md when you ask.** `board taskfile` says
  which items are on the board, and `board add --todo "signup crash"` adds one
  with its priority and kind, never twice. In Claude Code, `board_add` takes
  `todo`, and `board_remove` is new.

### Changed

- **The live recording in the README is new**: two Claude Code sessions, 23
  seconds, with today's names and buttons and the whole handoff note.
  `docs/live.mjs` records and cuts it, and can cut a take again.

### Fixed

- **Add task is beside the Tasks title on the page**, not on the Ready line, so no group
  ever moves it. Its form opens under the title.
- **Finished tasks open in the panel.** "30 more in the browser" opened a page with Done
  folded, sometimes behind the panel. Now **… 30 more** opens them where you are, 50 at
  a time, and **show less** goes back to five. The page's **Show more** has the newest 55, not 20.
- **In the Claude app a link shows one mark under the pointer**, the app's,
  not a line as well, and its pill no longer cuts into the words.
- **open in browser says where the page is** when its tab stays behind the panel.
- **In your terminal, `board` calls you "you"**, not `human`: in `list`, `show`, `tail`,
  `who` and what it refuses. An agent, a script and `--json` still get `human`.
- **`board release` says the task is ready for anyone**, not "back to todo", and
  `board taskfile` says which items are done, with a count of those on the board.
- **In the panel, "you" is you.** It meant this chat's Claude, and your own tasks
  said `human`. Now yours say **you**, in bold, and every agent goes by its name.
- **The panel's task.md list is what's left, as on the page.** Items on the board
  leave it for a count, **7 on the board · 1 done**, so one that is done there no longer
  offers **start**. Six items or fewer show whole, with no filters.
- **A card you made half width reads well in a side panel.** Project puts each
  value under its name, and Tasks puts who has a task under its title,
  with its own title the size of the others. On a
  phone's width, where half is too narrow for words, cards are full width; Clock,
  Weather and Timer still pair up, down to 390 pixels. The size you gave is kept.

## 0.17.0 — 2026-12-29

### Added

- **`open in browser ›`, at the top of the panel**, opens the board as a
  page: beside the chat in the Claude desktop app, in its own browser, and in
  your default browser from a terminal. It's there whichever blocks you show,
  and says `browser ›` in a narrow panel. In a terminal it's `board open`; typed in Claude Code,
  `/board browser`. If the page isn't running they start it, and it stops by
  itself 10 minutes after you close it.
- **Add task and Done on the page.** Add a task with how you'll know it is
  done, and finish one you hold: Done asks how you checked it, as
  `board done` does. An empty board starts with **Add task**.
- **`board help`**, `board --help` and `board <command> --help` say what each
  command does and how to use it. They printed one long line, as an error.
- **`board setup` offers to add `.modboard/` to `.gitignore`**, in a git repo
  that doesn't ignore it yet.
- **Three looks: Classic, Mono and Clear.** Press **Edit**, then **Look**, on
  the page, or type `/board look` in Claude Code. One tap, and every display
  follows. A small sample under them, on the page and in the panel, shows the look you pressed.
  Mono is grey until something needs you, and Clear is made for colour
  blindness. For one exact colour, use a terminal: `board colours bug orange`.
- **Access in the panel and the terminal.** Access is a block of its
  own in the panel, with its own tick and place in the order, and `board blocks`
  prints the same: each problem in one sentence with its fix. In the panel you
  can press the fix: it opens `/permissions`, or copies the path to Codex's
  `config.toml`. Each says `Checked by allowctl`.
  Both showed only a one-line summary.
  All three, the page too, count only the worst: `1 to fix`, or `1 minor
  issue` when there is nothing to fix.
- **Ask me first.** Where Claude can run risky commands without asking,
  press it in the panel, tick the commands Claude should ask you about, and it
  asks again. **undo** puts it back. It blocks nothing. It needs an allowctl with `revoke --ask`; without it, the button
  opens or copies `/permissions`.
- **Clean up.** One press in Access and Codex stops trusting folders that no
  longer exist, with **undo**. It needs an allowctl with `tidy`. Other Codex
  fixes open `config.toml`, or copy its path where it can't be opened.
- **Needs you, first on the panel.** Access to fix, a failed CI run and work an
  agent stopped partway, with a fix to press where there is one. The page has
  it too, above its cards, with a button that copies `/permissions` to paste in
  Claude Code. With nothing, `✓ All clear` and what it checked:
  `checked Tasks, CI, Access`. Access is read for this once you have allowctl,
  even with its card off; `board blocks off access` stops that.

### Changed

- **The page says how to put an agent to work.** Until one has worked on the
  board, the words to tell it are under your ready tasks, with **Copy**. **Claim** is
  now **I'll do it**: it gives the task to you, so an agent asked for the next one
  found nothing.
- **The panel says it too**: press the words and they go in your prompt box.
- **The first handoff says what to do with it.** Until an agent has picked one up, Needs
  you on the page has the words, with **Copy**. The panel has **pick up** for that.
- **A task you take yourself stays yours** until you finish it or give it back. The board
  took it back after 15 minutes at a terminal, or 4 hours on the page, and offered it to
  an agent. Agents keep their time limit.
- **`board setup` says how to see the board now**: `board open`, before any restart.
- **`board add` at a terminal says what to tell your agent**, until one has worked on the board.
- **Plainer words**: a claim that ran out says the agent `went quiet`, not `lease of … expired`,
  and `board show` gives your local time.
- **You are `you` on the page**, everywhere. Its messages called you `human`.
- **`board setup` ends with what to say**: to see the board, and to put an agent to work.
- **A shorter README.** It has what a newcomer needs. Every setting, block and
  command is in the new `docs/REFERENCE.md`.
- **Done on the page opens to the five just finished**, one line each, with who
  and how long ago. **Show more** has the newest 20; a task's ID is on hover.
  **Add task** is on the Ready line, so opening Done never moves it.
- **One Edit button on the page**, for **Look** and **Blocks**: two tabs, as
  **edit** has in Claude Code. Each tap on a block is saved as it's made, and a
  second tap puts the block back where it was.
- **Tasks on the page no longer counts the open agents** in its title: each task
  says who is on it. Turn on **Agents** to see every agent.
- **The Clock tells the time one way**: its alarms and their picker follow the
  clock, `16:15` or `4:15 PM` as your computer does. It no longer shows seconds.
- **Clock, Weather and Timer line up with the other cards** in a side panel, and
  are only as tall as what's in them.
- **The weather asks which city** when more than one has that name: type
  Springfield on the page and press yours. The terminal and Claude Code take the
  likeliest and say which it is; `Springfield, Illinois` picks one.
- **Start a task from the panel.** Press **start** on a ready task, or **pick up** on
  unfinished work, and the words for Claude are in your prompt box, after anything you
  typed. You press Enter.
- **Agents, Timer, Clock and From task.md are on or off everywhere at once.** Turn one on or
  off in the panel, on the page, in an app or with `board blocks`, and the rest follow, as
  Access and Project's blocks did. The panel kept its own list of these. The first time,
  what the page has on is added to your panel, and nothing is taken away.
- **The panel's list of blocks has a way back.** **‹ back to the board** is at the top of all
  three tabs. Folded groups name what's on in them (`▸ Project · Branch, CI`), the note
  says when a change reached the page (`saved · Agents off, here and on the page`), and the blocks are named and
  described by what they show: Usage is **Plan**, Compact is **Context**, Changes is
  **Git Changes**, as on the page.
- **Start your task.md from the panel.** Each item has **start**: the words for Claude to put
  it on the board and begin are in your prompt box. One already on the board shows its ID.
  The heading counts what shows (`4 of 11 open`; folded, `11 open · 4 P0`). Within a
  priority, items keep the file's own order. They were sorted by the length of their tag.
- **The panel's Tasks is shorter and says when.** Unfinished work starts folded to its
  title, since Needs you names it, and opens to facts set close together. In progress says how
  long (`claude 4 · 12 m`), and Done shows the last five with when; the rest open in the browser.
  A worktree's path is blue, as everything to press is.
- **The panel's Project reads plainly**: `CI  passed · 2 d ago`, with only the
  result in colour, not the whole row. Folded, it says what's new: `1 PR to review`,
  `tests passed`, `CI not working`. Outside a git repo it says so once, not in four rows.
- **The panel's Limits says when a low limit is back** without opening it: `5-hour
  92%, resets 12:00`. The names are the page's, `Context`, `5-hour` and `Weekly`, a
  reset after midnight says `tomorrow`, and **compact** is blue, as everything to press is.
- **One press starts the panel's timer**: **5 min**, **15 min**, **25 min**, or
  **other** for any length. The length was a button that changed with each press, then
  **start**. Once it's up there is only **clear**, and the line says which it was:
  `⏱ 25 min up`.
- **An alarm can be cleared where you set it.** In the Claude Code panel the next
  alarm has **clear** beside it; it took a typed command.
- **The city is set from the panel's clock**: press **set city**, or the city's
  name to change it. It showed a command to type.
- **The panel's weather reads like the page's**: `Partly cloudy · High 27°`. Once
  it is 20 minutes old it is grey and says so, `read 40 min ago`; it stayed bright, and
  said nothing for 45. It's read every 15 minutes, as on the page.
- **The Weather card keeps its last reading** when it can't be read, in grey with
  its age, and tries again every minute. It went blank, for up to 15 minutes.
  **Change** is by its title.
- **The Timer card shows only what you can do now**: the lengths to start, then
  the countdown and **Stop**, then `25 min up` and **Clear**. A length can't
  replace a running timer by accident. **Other** asks how many minutes, with a
  **Start** button; it was an unnamed box that only Enter started. On a phone its
  buttons sit two by two, not in a tall column.
- **The Live block is now Agents**, one line each, in name order so none moves.
  A grey one says when it was last seen: Codex doesn't check in every minute,
  so quiet isn't gone. Its id is still `live`.
- **Needs you on the page is an outline**, with a red edge when anything in it is
  urgent. It looked like a card you could move, and it is always first.
- **Sizing a card on the page follows your hand.** An outline shows the width it
  will have, and Escape leaves it as it was. The handle shows only at the edge,
  and the line under the board says it is there.
- **From task.md on the page puts the tasks first.** In a narrow card a title
  has the full width, with its kind under it. A kind with nothing open under the
  picked priority isn't offered, and a row says its priority only under
  **All**. What the card and `P0` are is on hover.
- **Uncommitted changes are a grey dot on the page**, not a yellow one: yellow
  there is for what needs you.
- **A new board shows what matters, in the order you'd ask.** Needs you, Tasks,
  Project (CI and changes), your task.md, then Limits, in the panel and on the
  page. Each of the last three shows only when it has something to say, and
  starts as one line in the panel. CI is read through your own `gh`, only in a
  repo whose origin is on GitHub; `board blocks off ci` stops it. If you had
  already chosen your blocks, you keep them.
- **Space parts the panel's sections, not lines.** Folded
  sections sit together as a list, and one blank line parts an open one, so the
  panel is shorter. The lines sat off centre in the desktop app.
- **The panel says less, once.** Tasks leaves out a total of none. A folded
  task file shows its count, and its priority once open. Commands allowctl has no
  name for read `find, nohup and 1 other`.
- **Project's folded line leaves out a block with no answer yet**, such as
  `tests` before any check is recorded.
- **The panel says why a command is risky.** Needs you lists each one with its reason
  (`find  can also delete files`), three at most, above **Ask me first**. It said only
  `find, nohup and 1 other`.
- **Access starts as one line while Needs you shows what to fix**, so nothing is
  said twice: `Access · 1 to fix above · 1 minor`. Opened, it has the minor ones
  with their buttons, the agents with nothing to fix, and the ones allowctl can't check.
- **An empty board has one thing to do**: give your agents their first task,
  with the words to say. It showed three zeros.
- **To do is now From task.md**, named after the file, so it isn't mistaken for
  Tasks. On the page it and Limits fold to one line.
- **The Blocks list starts with what helps the work**: Work, Project, Agents,
  then Time.
- **It's one board, by one name.** modBar, modPanel, the widget and the Board
  were four names for it. Now it's **the board**, and its parts are the line
  above the prompt, the panel `/board` opens, and the page in a browser or
  beside the chat. Commands and settings work as before, `band` and `pane`
  included; in `/config` they're called *Line blocks* and *Panel blocks*.
- **Asking Claude Code to "show the board" opens the panel, as `/board`
  does.** In the desktop app it opened the web page instead. Say "in the
  browser" for the page.
- **At your own terminal you are `human`**, as on the page, so `board claim`
  works without a name. An agent or a script is still asked for one, and a task
  `human` already holds is not claimed twice.
- **The clock counts down your timer.** With both ticked, Timer sits inside
  Clock on the panel, and while it runs the big digits are the countdown. With
  no alarm set, press **set alarm**. The city is grey beside the temperature,
  and an idle Timer no longer says `not running`.
- **A `feature` is soft pink, not blue.** Blue in the panel is now only for what
  you press: a fix, **undo**, **set alarm**, **set city**, a timer's length, **stop**,
  **clear**, **start** and **pick up**, the same in every look.
- **`blocks` on the line is now `edit`**, so it isn't mistaken for the board.
- **In a chat, the board starts short**: Needs you and Tasks, a fraction of
  its height before. **Show the whole board** opens the rest in place, and
  **Edit** does too. It is light or dark as the app is, and a narrow chat gets
  one column. The page in a browser is as it was.
- **The line above the prompt says first whether anything needs you**:
  `● 1 needs you · 3 ready · 1 in progress`, counted as Needs you in the panel
  is, risky permissions and failed CI included, and red when one is urgent. A
  click opens the panel. It showed a task's ID in a yellow box, and nothing for
  the rest. The model and effort are off it, since Claude Code shows both:
  `summary,model,effort,board` in *Line blocks* brings them back.
- **The panel says each thing once.** Tasks uses the page's words: **Ready** can be
  claimed now, **Waiting** waits on another task (both were under Not started).
  Open, its heading has no totals, since each group counts its own. Folded,
  Access counts what Needs you, above it, shows.
- **Agents says who is connected, everywhere**: on the panel, in `board agents`
  and on the `live` line, each by name in name order, and when a quiet one was
  last seen (`codex 1 seen 4 m ago`), in the page's words and order. The panel gives
  each a line, and `board agents` marks the one that is you. Who is on what is on each task.
- **Blocks you show, hide, move or resize in one app show in the others at
  once**, not within 30 seconds.

### Fixed

- **modBOARD's own `.modboard/` folder no longer counts as a change** in Git
  Changes, where it wasn't ignored yet.
- **`board done`, `show` and `release` with no task say how to use them.** They said
  `no task undefined`. At a terminal, an empty `board list` says how to add one.
- **Clear weather is a moon after dark**, `☾`, on every display. It was a sun.
- **A name no longer colours a Project row.** A branch called `fix-failing-login`, or
  a passing run of a workflow called Broken links, was red. A CI run that timed out and
  a pull request with changes requested are now red; they were grey.
- **A limit that has reset no longer shows as full** in the panel or on the line. It
  kept the old figure, in red, until your next message.
- **A new city that can't be read yet no longer shows the old one's weather** in
  the panel.
- **A new place for the weather shows everywhere at once.** Set in a terminal or
  another app, it could take 15 minutes to reach the page, and 20 to reach Claude Code.
- **The board's frame in a chat shrinks when you fold a card.** It kept its
  tallest height, with a blank space under the board.
- **A card in the last column can be made wider.** Its handle was on the right,
  with no room to pull; it is on the left there.
- **The page stays where you scrolled** when you switch priority or the board
  refreshes. It could jump to the top.
- **The priorities in From task.md no longer run past the end of their bar** in a
  narrow card.
- **The page's task buttons no longer stay grey after you size or move a card.**
  They could be off for up to 30 seconds.
- **Copying on the page works in the Claude desktop app's browser pane.** It
  refused, so `/permissions` and a task's folder had to be typed by hand.
- **`board serve --open` opens a board that is already running.** It stopped at
  `port 4477 is in use` and opened nothing.
- **You can type in the page's weather city and custom timer boxes.** The page
  cancelled every key but one in each.
- **Names and buttons on the page line up at the right edge** in a narrow
  panel.
- **Esc closes Look and Blocks on the page**, and the keyboard stays in them
  while they are open.
- **The title stays at the top of the panel.** It moved with Tasks, so putting
  Tasks last put the title in the middle.
- **A block you tick goes where it belongs**, in the order a new panel has:
  Tasks, Project, the task file, Limits. It went last, so Tasks off and on again
  was at the bottom. Any other block still goes last.
- **The arrows on the Order tab line up.** In a terminal the grey ones sat a
  column left of the rest.
- **The line under the panel's tabs is as wide as the tab's name** in the desktop
  app. It started too far left and ended too soon.
- **The clock's digits are solid in the desktop app.** Gaps between lines cut
  each one into three.

## 0.16.0 — 2026-12-26

The Board can show what your agents may do without asking, and what to fix.
Your settings are safer from mistakes and from two changes at once.

### Added

- **Access: is there anything your agents may do that you should fix?** A block
  of your own that runs `allowctl status --line --card` gets a card: each
  problem in one sentence with its fix, such as `Claude can run 3 risky
  commands without asking`, and one line for the agents that are fine. A row
  opens to the commands, files, websites and tools behind it. It needs
  [allowctl](https://github.com/Magithar/allowctl) 0.1.0 or newer, which
  modBOARD doesn't install for you.

### Changed

- **The docs cover Access**, tokens for your own blocks (`--secret`) and all
  twelve ready-made blocks, Limits among them.
- **A block of your own shows up to 500 characters**, not 60, and one it has
  to cut ends in `…`. Errors keep to 60.

### Fixed

- **The board no longer scrolls behind the open Blocks sheet.**
- **A mistake in `settings.json` no longer costs you your settings.** Changing
  one while the file couldn't be read replaced all of it. Now nothing changes,
  and the message names the file and what's wrong.
- **Settings changed in two places at once are both kept.**
- **A block of your own that times out stops everything it started**, not only
  the shell, so a stuck command no longer piles up in the background.

## 0.15.0 — 2026-12-03

modBOARD's views get names you can ask for: the CLI, the Plugin (modBar and
modPanel) and the Widget (the Board). Ask Claude to "open modPanel" and it does.

### Added

- **Names for the ways you see the board.** The **CLI** is the `board`
  commands. The **Plugin**, in Claude Code, is **modBar**, the line above the
  prompt, and **modPanel**, the whole board as a list beside your work. The
  **Widget** is **the Board**, the page with cards and buttons in your browser,
  Codex, Claude Desktop and Antigravity. The docs use these names throughout.
- **Ask Claude to "open modPanel"** (or the pane, or `/board`): the new
  `board_panel` tool opens it, and `blocks: true` opens it at the list of
  blocks.

### Fixed

- **A task set to ring when done rings only for its own board.** A session
  reading another board, or a fresh empty one, no longer makes this board's
  old done tasks ring again.
- **The blocks list lines up in the desktop app.** Names sit in a column of
  their own, and each of the Order tab's arrows has its own fixed box, so
  descriptions, arrows and the tabs' underlines line up in its font.

## 0.14.0 — 2026-12-03

An alarm now sounds in one place, the chat or board page you're using, and
one stop ends it everywhere. A bare time rings once. An agent can set up your
apps once you say yes in chat. Claude's weekly limit shows beside the 5-hour one.

### Added

- **An alarm sounds where you are.** It rings in the chat you have selected
  or last typed in, or the board page you last clicked; every other chat and
  page shows it quietly on the clock, with its **stop**. Stop it in any one
  and it stops in all of them. Closing the chat that was ringing passes the
  next alarm on to the chat you use next.
- **`board setup --yes`.** Ask any agent to *"set up the board"*: it shows
  you the `board setup --dry-run` list, and once you say yes in the chat, runs
  `board setup --yes`. Without `--yes`, setup still asks at a terminal.
- **Claude's weekly limit** shows as a bar beside the 5-hour one, on the
  board page and in the pane's Limits.

### Changed

- **A bare time rings once.** `board alarm 7:30` and `/board alarm 7:30` ring
  at the next 7:30, then are gone. To repeat, add days: `--days daily` (or
  `mon-fri`, `weekends`, `mon,wed,fri`) from the CLI, or `/board alarm 7:30
  daily` (or `weekdays`, `mon-fri`) in Claude Code. Alarms you set before
  this release keep repeating as they did.
- **A limit window that reset since its last reading says so**, `no recent
  reading` and a dash, instead of claiming 0%. A reading older than half an
  hour says when it was taken (`as of 02:04`) instead of counting days.
- **Limits line up in the desktop pane.** Bars, percents and resets keep their
  columns in the app's font, rules stay on one line, and project rows wrap
  instead of running off the edge.

### Fixed

- **A chat opened inside an alarm's minute doesn't ring it again**, even
  after it was stopped in another chat.
- **A Codex agent shows as live for its whole lease.** Codex sends no presence
  ping, so it dropped off "who's here" after a few minutes. Its name also stays
  its own while it could still be working or holds a claim.
- **Archiving a task can't be undone by a write in flight.** A change decided
  on the whole task now conflicts and is made again on the archived one.
- **A secret with non-ASCII characters reads back as you set it** from the
  macOS keychain, which hands it back as hex.
- **The board's MCP server answers each request once** when it restarts
  mid-request, and an error from the system (like a missing file) comes back
  with a valid JSON-RPC error code.
- **The shared alarms file is safe from a stalled process**: one that paused
  past the lock's takeover writes nothing and leaves the new holder's lock.

## 0.13.1 — 2026-11-30

### Added

- **`board --version`** (or `-v`, or `version`) says which modboard you have.

### Fixed

- **The board's own folder is not your uncommitted work.** In a project that
  hasn't put `.modboard/` in `.gitignore` yet, every handoff and check said
  "uncommitted changes" even when your code was committed. The board's files
  no longer count; your own changes still do.

## 0.13.0 — 2026-11-30

One command connects modBOARD to every app you have, cards on the board page
resize from their edge, and the pane's Tasks folds like Limits. This is the
first release on npm since 0.11.1: 0.12.0 was committed but never
published, so its changes (below) arrive on npm with this one.

### Added

- **`board setup` connects every app in one go.** It finds Claude Code,
  Codex, Claude Desktop and Antigravity, says what it would change in each,
  and connects the ones you say yes to: the mod, the Codex plugin, Claude
  Desktop's settings (backed up first) and the Antigravity panel. It asks at
  a terminal, so an agent can't run it for you; `--dry-run` only lists; and
  running it again leaves what is set up alone. Both installs come from your
  copy of modBOARD, so they always match the `board` command. After
  `npm update -g modboard`, it offers to update each app still holding the
  old version: the mod, the Codex plugin and the Antigravity panel.
- **A Claude Code marketplace in the repo** (`.claude-plugin/marketplace.json`),
  so the mod installs with `claude plugin install` instead of `--plugin-dir`.

- **Size a card by its right edge.** On the board page, drag a card's right
  edge to make it wider or narrower: it snaps to whole columns and the
  others slide aside. Double-click the edge for its usual width. Sizes are
  kept with your block order, so every app shows the same; a card is never
  wider than the columns there are. In a narrow side panel it is half or
  full width: one you never sized is full, and the squares pair up.

### Changed

- **A task's kind comes right after its ID on the board page**, in a column
  of its own, as in the mod (`T-005  feature  Ghost task`), so titles line
  up and a handoff sits under its title.
- **Tasks folds in the mod, as Limits does.** `▾ Tasks · 3 in progress ·
  5 waiting · 21 done` is a heading: a click folds every group away and the
  totals stay; the band's task box opens it again with the task's group.
- **`blocks` stays on a short band.** When the line is short, the model and
  effort go first (Claude Code shows them in its own header), and `blocks`
  and `modBOARD` stay to the end: `blocks` is the only way to the list.
- **No project name beside the logo in Antigravity's panel.** The header
  is the logo and its buttons, as in every other app.
- **No empty Project section in the mod.** With nothing ticked under it,
  the Project heading isn't drawn; the Blocks tab lists what can go there.
- **The Limits card lines up:** its bars run up to the figures, the last
  figure ends at the card's edge, and an empty bar's track shows.

### Fixed

- **Antigravity's panel follows Antigravity's theme.** Antigravity styles a
  plugin's panel with its own colours, so the light and dark button there
  did nothing you could see, or left white text on white cards. In the panel
  the board now follows Antigravity's light or dark theme, and the button is
  hidden; everywhere else it works as before.
- **Apps show the new board page after an update.** Codex kept drawing the
  page it first loaded, through updates and restarts, because apps keep a
  widget's page by its address. The address now carries a fingerprint of the
  page (`ui://modboard/board-<hash>.html`), so a new page is fetched fresh.
- **A deleted project folder is named as the cause.** When the board can't
  run at all, the mod checks the session's folder: if it is gone, the pane
  says so instead of asking whether node is on PATH.
- **The header has room under an app's own bar.** Codex resets a page's
  body padding to nothing, which put the logo and buttons hard against its
  tabs; the page's spacing now lives on a wrapper of its own.

### Docs

- Pictures of the board page (`docs/page.mjs`, from a demo board it seeds
  itself), including the Blocks sheet, and the pane pictures and system
  diagram brought up to date.
- Screenshots of the board in Codex, Antigravity, Claude Desktop and the
  Claude desktop app's Code tab, in the README and `docs/HOSTS.md`.
- The To do pictures show the list as it is now: each row's priority and
  kind, the `all tags` button, and the file it came from under the list.
  `docs/pane.mjs` draws them, and the tutorial's examples match.
- The live demo is re-recorded, and `docs/live.mjs` records it again in one
  command: three real Claude Code sessions on a demo project of its own.
- The quick start is now install, `board setup`, "show the board"; the
  tutorial, the agent setup guide, `docs/HOSTS.md` and the skill follow it.

## 0.12.0 — 2026-11-29

The board leaves the terminal: the same live board, with its buttons, in the
Claude desktop app, Codex, Claude Desktop, Antigravity and your browser, and
every one of them in step.

### Added

- **The board in every app.** `board mcp` serves it as an MCP App: Codex's
  desktop app and Claude Desktop draw it as a live widget with Claim, Note
  and Release buttons, and a terminal host gets it as text. A Codex plugin
  (`codex plugin add modboard@modboard`) brings the board and the skill;
  `board antigravity` adds a side panel to Antigravity. `docs/HOSTS.md`
  says, per app, how to connect and whether it has been tried.
- **In the Claude desktop app, beside the chat.** Ask Claude to *open the
  board*: `board launch` adds a `modboard` entry to the project's
  `.claude/launch.json`, and the live board opens in the browser pane. The
  first session in the desktop app says so once.
- **A dashboard in your browser.** `board serve --open`: this machine only,
  its buttons act for you, and only the page it served can press them (a
  per-run token, its own origin, JSON only). `--read-only` turns them off.
- **Every display in step.** A change shows everywhere at once, whoever made
  it: the board page hears it from the server (`/api/changes`), the widgets
  and Antigravity's panel keep one `board_changes` call open, and the mod
  watches the files itself. Measured on a real board: under a second in
  every app, about a quarter of a second on the page.
- **Blocks everywhere.** A Blocks list on the board page ticks what shows,
  for every app at once; drag a card to move it. Ready-made blocks for the
  clock, the weather (Open-Meteo, nothing sent until you name a place), the
  timer, your `task.md`, each agent's context, and who is live.
- **Blocks of your own, in every app.** `board blocks add deploy --run
  "<command>"` shows a command's first line on every display. Kept in your
  own settings, never a project's, confirmed at a terminal, and run with the
  project's own folders off `PATH`.
- **Network guard.** A block that needs the network names its hosts and gets
  HTTPS to those alone, no redirects; `board blocks network off` stops all
  of it.
- **Alarms on every display.** `board alarm 7:30 --days mon-fri` rings on
  every open board page and in Claude Code. An agent rings you once with
  `board_alarm` (now, at a time, or in some minutes), on the first display
  open.
- **One timer for every display.** `board timer 25 --note "the build"`, the
  Timer block's buttons, `/board timer`, or an agent's `board_timer`. In the
  mod its length turns like `P0` (5 to 60 min); stop is red while it runs.
  It rings once, on the first display that watched it run down.
- **The board picks up new code by itself.** `board mcp` and `board serve`
  run a small front and a worker; when the board's code changes, a fresh
  worker takes over between requests, so an app never needs restarting after
  an update.

### Changed

- **The mod's task section is called Tasks**, as on the board page, on the
  Blocks and Order tabs. Under the pane's title, a Tasks line gives the
  page's three totals: `Tasks  1 in progress · 7 waiting · 21 done`. The
  counts left the title line. Settings that say `work` keep working.
- **Buttons only where a person presses them.** The widget's tools are
  offered only to an app that draws MCP Apps, since Antigravity showed that
  an app may hand a widget-only tool to its model. Antigravity's panel is
  treated as a display, never an agent.
- **One block contract (v1)** feeds every display; a malformed block shows
  as an error card that says why.

### Fixed

- **The storage contract no longer fails on a slow machine.** Its test for
  a refused stale write gave the new owner a 50 ms lease, which could run
  out before the test read it back. The new owner now holds a minute.
- **Finding the board no longer runs a project's own `git`**: the lookup
  leaves the project's folders off `PATH`, as blocks do.

## 0.11.1 — 2026-11-25

### Fixed

- **A done note or handoff that already says `VERIFIED:` or `HANDOFF:`
  shows it once.** The board writes the word itself, so
  `board done --note "VERIFIED: tests pass"` used to read
  `VERIFIED: VERIFIED: tests pass`. A note that is only the word still
  counts as no note.
- **A handoff's points line up with its title's words**, past the `▾`
  before it, as a group's rows sit under its heading.

## 0.11.0 — 2026-11-25

### Changed

- **A task's kind reads at a glance in the pane**, in a column after the ID
  (`T-001  feature  Add password reset`): `kind=feature` shows as `feature`
  in soft blue, `kind=bug` as `bug` in soft red and `kind=review` as
  `review` in soft violet, each quieter than the yellow that needs you.
  Any other kind shows its value in grey. The
  column only appears on a board where some task has a kind, is the same
  width in every group, and the handoff under a task lines up with its
  title. Other labels follow the title as `key=value`. `board list`
  and the tools keep the full label.
- **Bold means it opens.** The group headings are bold, and so is the
  title of a task with a handoff to show or hide, with the headings' arrow
  before it. Every other title is plain white, yours too: your own tasks
  say `you` at the right, as before.

### Added

- **A task's title shows or hides its handoff.** Under Unfinished, press
  `Add password reset` and the handoff points, `where`, `path`, `files` and
  `check` fold away, leaving the one row; press it again to bring them back.
  Each task starts open and stays as you left it. The title is bold, as
  the group headings are, with their arrow before it: `▾ Add password reset`
  open, `▸ Add password reset` folded.

### Fixed

- **A killed Codex or shell agent no longer holds its work for 15 minutes.**
  These agents send no presence ping, so each claim now records the agent's
  own process. Once that process has exited, the next board read frees the
  claim, with a handoff if the agent had recorded work. `board tail` says
  `(its process exited)`. Inside Codex's sandbox, where no other process can
  be seen, the claim records the Codex thread, and the first reader outside
  the sandbox (the Claude pane, or you at a shell) finds the Codex process
  from the session file it keeps open. When the board can't tell, it still
  waits for the lease: no `ps`, calls under one name from unrelated
  processes, or another machine. A Claude session is still followed by its
  presence ping.

## 0.10.0 — 2026-11-24

Running many agents at once, with ideas from Vercel's Board: agents take the
next ready task in one step, tasks can wait on others, and finished work can
ask for a review.

### Added

- **Checks is now Project**, since it holds where the project stands (branch,
  changes, pull requests), not only checks. `checks` in the `pane` setting or
  a saved list still works. The label column is wider, so `changes` no longer
  touches its value, and `prs` says `none open`.
- **The blocks list groups as the pane does:** the bars under `▶ Limits`,
  and the ready-made blocks and your own command blocks under `▶ Project`,
  below the single blocks, folded, with a blank line above each. Pressing a
  group's row opens or folds it. A group has no tick of its own: it's on the
  pane while any row in it is ticked, so the list and the board can't
  disagree. Rows on both tabs start with a capital (`Work`, `Pixel-clock`),
  and the bars are one `Limits` row on Order; settings keep the lowercase
  names.
- **A blank line under the board's last section**, so it no longer touches
  the pane's edge.
- **Ready-made blocks you turn on with one tick:** `branch`, `changes`, `ci`,
  `prs` and `tests`, on the blocks list in Claude Code or with
  `board blocks on <id>`, shown under Project and by `board blocks` for any
  agent. Reviewed commands, no shell: a project's own `git` or `gh` never
  runs, git's program-running settings are switched off, and a repo whose
  config sets a filter or diff driver isn't read. Each block has its own
  refresh and timeout, never overlaps, and says what it needs (gh missing, not
  signed in, offline). `tests` shows the last `board check` and never runs
  your tests. Which are on lives in your own settings, shared by every agent.
- **`board block add / list / remove`** installs your own storage blocks
  into your blocks folder, a file or a package folder, copied so later changes
  in a project don't reach them. Adding shows the code and asks you to type
  `yes`. `list` also says which block this board uses and whether it will run.
- **`board run T-004 -- <command>`** runs any command on a task you hold and
  keeps the claim alive however long it takes, then exits with the command's
  code. For Codex and other CLI agents running a long build or test suite.
- **`board claim --next`** picks the first ready task and claims it in the
  same locked step, so agents racing for work each get a different one.
  `--label` limits it to tasks with those labels; `--wait 10m` waits for one
  to come ready. Exit 10 when nothing is ready. `board_claim` with no id does
  the same in Claude Code.
- **Tasks that wait on others:** `board add --after T-001,T-002`. Such a task
  can't be claimed until those are done (exit 9). `board list` and the pane
  say `waits on T-001`.
- **Labels:** `board add --label kind=bug`, shown beside the title in
  `board list` and the pane. `list --label` and `claim --next --label` filter
  by them; `list --ready` shows only what can be claimed now.
- **`board done --review`** also adds a review task that waits on the work,
  labelled `kind=review`. `claim --next` never hands it to whoever finished
  the work.
- **Lease length per claim:** `claim --lease 1h`, and `heartbeat --lease 1h`
  for every claim you hold. A claim keeps its length through renewals.
- **`board tail`** follows the board as it changes, one line an event
  (`--json` for scripts; `--since 0` from the start).
- **An agent skill** (`skills/modboard`), for agents that load skills:
  `npx skills add Magithar/modboard`.

### Fixed

- **Claude Code keeps its claims through a long tool call.** A Bash call
  longer than the lease (a 20-minute test run) used to let the claim expire,
  since the heartbeat came only after each call. Now each presence ping
  renews the claims while a call is still running.
- **A one-off alarm slept through rings when the session sees it**, not a
  day late at the same time; one more than an hour late is shown as missed.
- **The Done group shows the newest 20**, then how many more, so a board with
  thousands done opens as fast as a new one.
- **A command block that hangs no longer holds anything up.** It used to
  block the session's start and every other command block behind it, and a
  new copy started every 30 seconds. Now each block runs alongside the others,
  writes its own result, and isn't started again while it's still running. The
  pane's board poll doesn't stack up either.
- **Old finished tasks move to an archive.** A task done more than 14 days
  ago (`BOARD_ARCHIVE_DAYS`, `off` for never) moves whole to
  `archive.jsonl`, and `board.json` keeps a stub with its last note. On a
  3,000-task board, `board.json` went from 18.7 MB to 1.3 MB and a write from
  about 220 ms to 60 ms. `board show` and `board who` still read the whole task.
- **`board tail` reads only the end of the ledger** for new events, not the
  whole file every half second.
- **The board's own files never count as changed files** in notes and
  `board who`, even where `.modboard/` isn't in `.gitignore`.
- **A downloaded project can no longer run its own code through modBOARD.**
  `.modboard/config.json` could name a block file or a package in the
  project's `node_modules`, and every `board` command (and Claude Code, at
  session start) ran it. Now `config.json` can only name a block, and the code
  comes from your own blocks folder (`~/.config/modboard/blocks`), which only
  `board block add` fills, after a person types `yes` at a terminal. Paths,
  path tricks and symlinks out of the folder are refused (exit 12), and the
  pane and Claude Code's toast say why in words. **Moving:** install your
  block with `board block add`, then name it in `store`.
- **The file store survives a writer that stalls.** An agent frozen
  mid-commit for over 10 seconds (a sleeping laptop) could overwrite another
  agent's write and reuse its event number. The lock now carries a token, and
  a writer that lost it writes nothing.
- **A half-written ledger line no longer breaks the board.** Readers skip it,
  `board doctor` reports it, and the next commit cuts it off, along with
  events a crash left that the state never got. `doctor` also reports event
  numbers used twice or out of order.
- **`board.json` is flushed to disk before it replaces the old one**, so a
  power cut can't leave it empty, and it's written on one line, about half
  the size.
- **Whoever finished a task can't claim its review by id** either, not only
  through `claim --next` (exit 11).
- **T-1000 sorts after T-999**, in lists and for `claim --next`.
- **Boards stay light as they grow.** A new note with the files the work
  changed takes the list off earlier notes from the same checkout and branch,
  and `board view` (polled by the pane) sends a done task with its last note
  only.
- **A long `board check` renews the claim while it runs**, so a test suite
  longer than the lease can't lose it. A note after a lease ran out says the
  board took the claim back, and when.
- **A note can't start with `VERIFIED:`, `HANDOFF:` or `CHECKED:`**, which the
  board writes itself and displays read.
- **Text that starts with dashes** can go after `--` or as `--flag=value`, and
  the Claude Code tools pass text that way.

### Docs

- **`docs/AGENT-SETUP.md`**, a setup page written for agents: point any
  coding agent at it and it installs the CLI, ignores `.modboard/` and adds
  the protocol to `AGENTS.md`.
- The README covers the new commands, exit codes 9 and 10, and the new tool
  inputs.

## 0.9.0 — 2026-11-23

Two ideas from readers: command blocks that say when their result is old,
and which agent changed which file.

### Added

- **`checks`**, a block for the pane: every command block under one
  **Checks** heading, folding like Clock and Limits. On the list of blocks it
  stands for them all, so the list stays short; a command block named in
  `pane` or `band` still shows by itself.
- **Command blocks keep their last good result.** A command that fails no
  longer goes blank. A result older than 5 minutes says its age in grey
  (`12 min ago`); one whose command has failed for 5 minutes says `not
  updating since 14:02` in yellow, and the folded heading names it in yellow.
  The `stale` setting changes the 5 minutes.
- **Under Checks, a success is green and a failure red**, read from the
  result's words (`success`, `passed`, `✓`; `failed`, `error`, `✗`). A failure
  wins (`1 failed, 41 passed` is red), and `0 failed` is no failure.
- **Handoffs and checks record the files the work changed**: those the
  worktree's branch changed since it left the main line, and those changed
  and not committed. `board show` lists them, and the pane shows a `files`
  row under a handoff, as many as fit, then `+3`.
- **`board who <file>`**: which agents changed a file, on which task, the
  latest first, with where the work was. Claude Code gets a `board_who` tool.

### Docs

- The README and the tutorial cover Checks, the `stale` setting, the `files`
  row and `board who`; the README has a picture of Checks
  (`node docs/pane.mjs pane-checks` draws it).

## 0.8.1 — 2026-11-22

Agents can turn the alarm off as well as on.

### Added

- **`board_alarm_off`**, a tool for Claude agents: stop a ringing alarm and
  clear the alarms set, all or just one time (`at`).

### Docs

- The README and the tutorial cover `board_alarm_off`, and the README has
  pictures of the Blocks and Order tabs, the pixel clock and the clock ringing
  (`node docs/pane.mjs` draws them); the band's picture shows **blocks**.
- The README and the tutorial list the **blocks** button on the band, and the
  tutorial has the new pictures too.
- CONTRIBUTING says how to redraw those pictures; the README's project
  structure lists them and the alarm's sound.

## 0.8.0 — 2026-11-22

A clock for the board, with the weather beside it and an alarm that agents
can ring when important work is done. And a list of blocks you can tick and
reorder without touching a setting.

### Added

- **`blocks` on the band, before `modBOARD`**, in the logo's orange. It opens
  the pane at a list of the blocks the board can show; click a row to tick it
  on or off, then `modBOARD` to see the board. A newly ticked
  block goes last. Pressed again while the list shows, `blocks` closes the
  pane. The choice is kept between sessions; a `pane` setting changed in
  `/config` since wins over it.
- Every block with a part in the pane is on the list by itself, your command
  blocks too (described by their command). `model`, `effort`, `clock` and
  `context` stay off it: the band or `compact` shows them already, and
  `pixel-clock` is the clock to tick. They still work when named in `pane`.
- **`pixel-clock`**: the time in large pixel digits, three rows tall, with
  the weather beside it and the next alarm under it. In the band, the time
  plainly with the next alarm.
- **`weather`**: `☀ 18°` on the band, from Open-Meteo, once `location` is set
  in `/config` (a city or `latitude,longitude`; `units` for °F). Nothing is
  sent before then, and only the location. Read every 20 minutes; offline,
  the last reading stays and says how old it is.
- **An alarm**: set `alarm` in `/config`, or `/board alarm 7:30` from the
  prompt (`/board alarm off` clears it). At its minute: a toast, a
  notification, a chime for up to a minute, and a **stop** button on the clock.
- **Ring when it's done**: `board add "…" --ring` (or `board ring T-004`,
  `--off` to undo) flags a task, and the pixel clock's alarm chimes three
  times when it turns done, whoever finished it: Claude, Codex or a person.
  `board_add` takes `ring: true` for agents.
- **`board_alarm`**, a tool for Claude agents: ring now with a note, or once
  at a time or in some minutes. At most once a minute for ringing now;
  `/board alarm` lists the ones it set and `/board alarm off` clears them.
- **modboard asks where you are** for the weather, once, when you tick
  `pixel-clock`: your IP's city, a city you type, or not
  now. Esc means no weather; `/board location`, or asking Claude (the
  `board_location` tool), asks again. Kept between sessions; `location` in
  `/config` wins over it.
- **An Order tab on the list of blocks**: the ticked blocks, numbered in the
  board's order, with **▲ ▼** to move one a place (grey where there's no
  room). The moved row lights up for a moment. Each tick and move is saved
  as it's made, and kept between sessions; at the right of the tabs, in
  yellow: `saved · added agents · order changed`. `modBOARD` shows the board.

### Changed

- **The pixel clock has a heading**, `▾ Clock`, like Limits. Folded, it is one
  line: `▸ Clock · 13:46 · ☀ 31° · ⏰ 14:00`. A ringing alarm opens it.
- **The pixel clock's column**: beside the digits, one column of three rows:
  the weather and place, the conditions, the next alarm. Too narrow, it goes
  under the digits. An alarm note that only repeats the time ("Alarm set for
  2 PM" at 14:00) is left out.
- **`agents` is one line**: `Live  ● claude 1 (you)  ○ codex 1`, a green dot
  for an agent seen in the last 90 seconds, a grey one for the quiet. All of
  it grey but the dots, since none of it is pressable.
- **The pane opens at once**, from `modBOARD`, a task's box or `/board`, on the
  last reading, and reads the board again just after.
- **Smoother scrolling.** The 3-second poll writes only what changed, so the
  pane is no longer redrawn for nothing; and each drawing reads what it needs
  at once, not one value after another.

### Fixed

- A task done while the mod reloaded never rang: what was seen done is kept
  in the session's state now, not the module's.
- An agent's alarm at a bare `1:30` rang at 01:30 at night; it now rings at
  whichever 1:30 comes next. `13:30`, `01:30` and `1:30am` are taken as written.
- Weather signs are one column wide (`☁` for partly cloudy, `☇` for thunder),
  so no stray characters are left behind in terminals that draw `⛅` two wide.

### Docs

- The README and the tutorial cover the pixel clock, the weather, the alarm,
  `board ring`, `board_alarm`, `board_location` and the list of blocks. The
  roadmap's pixel clock and weather item is done and gone from the roadmap.

## 0.7.1 — 2026-11-21

A session that crashes now keeps its place, as a session that hands off
does. The idea came from a reader, who asked for the last known path even if
it might be stale.

### Changed

- **A crashed session's work shows as unfinished.** When the board frees a
  task because its session went silent, or its lease ran out, and its agent
  had recorded work on it (a note or a check), it writes a handoff for it:
  "claude 1 stopped responding (its session went silent); read the notes
  above". The task then waits under Unfinished, named after the agent that
  left it, not under Not started. A task claimed with nothing recorded still
  goes back to Not started.
- **That handoff carries the last place the work was seen**, from the task's
  latest note that has one (a check, usually), so the `where`, `path` and
  `check` rows show. It is marked as such, since the work may have moved on
  after: `login @ 9056822 · last known, may be stale` in the pane, and
  `(last known, may be stale)` in `board show`.

### Docs

- The README says what happens to a crashed session's task. The roadmap item
  is done and gone from the roadmap.

## 0.7.0 — 2026-11-21

A handoff now says where the work is and what last passed there, so the next
agent can pick it up quickly.

### Added

- **Handoffs record where the work is.** `release` and `release-all` save the
  worktree, branch and commit, and whether anything is uncommitted. That
  includes the handoff a Claude session writes when it ends. `board show`
  prints them under the handoff, and `release` says where the work is.
- **`board check <id> "<command>"`** runs a check in your checkout and
  records it only if it passes, with the worktree and commit it ran at. A
  failed check exits 8 and records nothing, and only the task's holder can
  run one. `--passed` records a check you already ran yourself; `board show`
  marks it as reported.
- **A `board_check` tool for Claude Code**, which records a check the agent
  ran and saw pass. `board_show` and `board_release` now tell agents about
  the worktree and the last check.
- **Under a handoff in `/board`**, apart from its points, three rows a blank
  line apart, grey labels and plain values, lined up like the Limits rows:
  - `where`: the branch and commit, and any uncommitted changes.
  - `path`: the worktree, from `~`, cut from the start so its own folder
    shows. It is a button: a click puts `cd '<path>'` on the clipboard and
    it reads `✓ copied` for a moment; where the surface can't copy, a toast
    gives the path.
  - `check`: the last check that passed, and whether it ran before later
    changes.

### Docs

- The README and the tutorial cover `board check`, what a handoff records,
  and the new rows; the protocol for agents now says to record checks that
  pass.

## 0.6.3 — 2026-11-20

Two pane blocks get names that say what they show, so the pane setting no
longer lists two blocks that both start with "task".

### Changed

- **`tasks` is now `work`**: who's doing what, in the In progress,
  Unfinished, Not started and Done groups.
- **`taskfile` is now `todo`**: your task.md, under the pane's To do heading.
- **The default pane setting** is `work,todo,compact,usage`.
- **The old names still work.** A `pane` or `band` setting that names `tasks`
  or `taskfile` shows the same blocks as before, so nothing needs changing
  after an update. Both old names stay reserved, so a block of your own can't
  take them; neither can `work` or `todo`. A block of your own already called
  `work` or `todo` is now skipped, with a toast saying why: rename it in
  **Your own blocks**.

### Docs

- The README's block table, the tutorial and both diagrams use the new names.

## 0.6.2 — 2026-11-20

modBOARD is now described as what it is: one board for every agent and every
person, where you decide what's on it. No code changed; the CLI and the mod
work as in 0.6.1.

### Docs

- **A new tagline**: "One board for every agent and every person. You decide
  what's on it." It replaces "one task board" in the README, the npm
  description, the plugin description and the GitHub About text.
- **The README leads with blocks.** "What it does" says who it's for (several
  agents at once, switching between agents, your project at a glance), and its
  table starts with choosing what's on the board. Quick start gains an
  optional step 4, choosing your blocks, and What you see and Settings point
  to making your own.
- **The tutorial follows**: its intro ends with choosing what the board shows,
  part 8 opens by explaining blocks and adds a `branch` block beside `ci`,
  and When something looks wrong covers a block that shows nothing or is
  skipped.
- **Keywords**: `dashboard` and `configurable` replace `task-board` and
  `kanban` on npm, in the plugin and on GitHub.

## 0.6.1 — 2026-11-20

`board` refuses a flag it doesn't take instead of dropping it, found by
the first live run with real Codex, and every push now runs CI.

### Changed

- **`board` refuses a flag the command doesn't take**, and names the ones it
  does: `board: add doesn't take --description; it takes --as, --json, --desc,
  --accept`. Before, a guessed flag was dropped without a word, so an agent
  that wrote `--description` saved its task with no description. Found by a
  live run with Codex.

### Tested

- **A live run with real Codex** (Codex CLI 0.155.1), where before a shell
  stood in for it. Told only to do what it could, it took the name `codex 1`
  by itself, claimed before writing, finished with a verification note after
  `done` without one was refused, and left a task another agent held alone.
  The README's Testing section has the results.
- **CI on GitHub Actions.** Every push to `main` and every pull request runs
  `npm test` on Node 18, 20 and 22, and `claude plugin validate .` and
  `claude plugin test .` with the latest Claude Code.

### Docs

- The README has a CI badge, the Codex run, and exit code 2 now covers a
  flag the command doesn't take.

## 0.6.0 — 2026-11-20

Sessions name themselves, the board shows your project's own task file with
its priorities, and the display is quieter and clickable: colour, marks and
words appear only where they tell you something.

### Added

- **Sessions are named for you**, by what they run and when they joined:
  `claude 1`, `claude 2`, `codex 1`. Nothing to set: a Claude session joins
  when it starts, and a Codex thread when it first runs `board` (Codex marks
  its shells with `CODEX_THREAD_ID`). A session keeps its name while it's
  open; a new one takes the lowest free number. `BOARD_AGENT` still picks a
  name of your own. New `board join` and `board whoami` commands.
- **Your task.md on the board.** When the project has a `task.md`,
  `tasks.md` or `todo.md` (upper or lower case) at its root or in `docs/`,
  the pane shows what's left in it under **To do**, read again on each
  click. Checked-off items stay out. Nothing in it is claimed or written; to
  work an item through the board, `board add` it.
- **Task file priorities.** P0–P9 are read from headings (`## P0 — …`,
  `## Sync (P1)`), from items (`- [ ] P2 …`, which wins over its heading)
  and from tables with a Priority column. A priority button beside To do
  turns through the tiers the file has, `P0`, `P1`, …, `all`, the way the
  effort button turns through levels. `all` lists every item with its
  priority, unprioritised ones last, marked with a dash.
- **`board taskfile`** prints the task file's items; `--json` gives them as
  data. It reads no board and writes nothing.
- **A `compact` block**: the context window as a bar, like the 5-hour
  limit's, and a button that compacts the conversation, the call `/compact`
  makes. It shows from the start: Claude Code's own estimate until the first
  reply, then each reply's measurement.
- **A `modBOARD` button on the band**, bold in the logo's green, at the
  line's right end. It opens the `/board` pane, and closes it when it's
  open. On a short line, model and effort drop before it.
- **Collapsible groups.** In progress, Unfinished, Not started and Done are
  each a heading you click to open or close, with a count: `▾ In progress ·
  3`. What needs you starts open; Not started and Done start closed.
- **A Done group** lists what's finished, latest first, and who finished it.
- **A Limits heading** over the context and 5-hour bars, which folds like
  the groups. Folded, it keeps the figures: `▸ Limits · context 72% ·
  5-hour 64%`, each yellow or red as its bar would be.
- **A red line when the board stops answering**: `board not updating: …`
  at the top of the pane, with the reason, until the `board` CLI answers
  again.
- **A taller `/board` pane**, room for the whole board. Where the surface
  gives less, the pane scrolls with the mouse wheel.
- **A tutorial**, [docs/TUTORIAL.md](docs/TUTORIAL.md): from install to two
  agents sharing a board, reading the display, your task.md, other agents,
  settings, and what to do when something looks wrong.
- **A roadmap**, [ROADMAP.md](ROADMAP.md), starting with `/board colours`.
- **A logo**, at the top of the README.

### Changed

- **Default blocks.** The band is now `summary,model,effort,board`; the
  5-hour limit and the context moved to the pane, which is
  `tasks,taskfile,compact,usage`.
- **A shorter band**: `2 waiting · 1 active   [T-005]   Sonnet 5.5   low`.
  `active` is green, and the model and effort lose their labels.
- **Each unfinished task is a yellow box on the band**: `[T-005] [T-008]`,
  up to three, then `+N`. A box is a button: it opens `/board` at
  Unfinished, and pressed again folds the group. It replaces "T-005 stopped
  partway, pick it up".
- **A claim gone idle leaves the band**, since its lease frees it on its
  own; in the pane its row reads `codex 1 · idle`, in yellow.
- **"Needs picking up" is now "Unfinished"**, and its handoff shows under
  each task as points, one per part the agent separated with a semicolon.
  It replaces "see its note". Handoffs are now asked for as "done X; left Y;
  see Z".
- **A quieter pane.** It opens with `modBOARD`, this session's name and the
  counts. Rows lose their ◐/○ mark and name only who (`claude 2`, `you`),
  since the heading says what. IDs are grey. A heading's name is a bold
  button and its count grey beside it. Each open group has room around it,
  and a grey rule parts the board, To do and the bars.
- **Colour only when something needs you**: yellow from 70%, red from 90%.
  With room left, usage and context stay plain (usage used to be green).
- **The weekly limit is left off the board**; `/usage` has it.
- **The clock** in the pane is dimmed instead of bold.

### Reading task files

- Tables are read when they have a task column and a priority or status
  column; a status of done, complete or ✅ counts as checked off.
- Struck-through items (`~~old plan~~`) count as done.
- Once a file checks anything off, its plain bullets are notes, not tasks,
  and are left out.
- Markdown marks (`**`, backticks, link syntax) and status emoji are taken
  off item text and headings for display.
- A broken link named `task.md` reads as no task file, not an error.

### Docs

- The README is reorganised: what it does, a demo, a three-step quick
  start, everyday commands, what you see, settings, how it works, then
  making your own blocks, with reference material folded away.
- Screenshots of the `/board` pane and the task file, and a sharper live
  demo, re-recorded at retina resolution with the automatic names.
- The diagrams show the new names and groups, in the logo's green.

## 0.5.1 — 2026-11-19

Docs and package details only. The code is the same as 0.5.0.

- npm keywords now match the GitHub topics, so npm search finds modboard
  under `claude-code-plugin`, `llm-agents`, `coding-agents` and more.
- The package now includes `CHANGELOG.md`.
- The README links to the changelog and to a new contributing guide, and its
  badges show the license, release, npm downloads and Claude Code version.
- The live recording in the README is re-recorded with the modboard name.

## 0.5.0 — 2026-11-19

First release on npm: `npm install -g modboard`.

### Renamed

- **agent-board is now modboard**, everywhere: the npm package, the Claude Code
  plugin, the README and the GitHub repo
  ([Magithar/modboard](https://github.com/Magithar/modboard); the old URL redirects).
  npm refused `agent-board` as too close to an existing `agentboard`.
- The plugin's tools are now `mcp__modboard__board_*`, and the pane is titled
  "modboard".
- New boards go in `.modboard/`. A board already in `.agent-board/` keeps
  working where it is.
- Unchanged: the `board` command and the `BOARD_*` environment variables.

### Added

- **Your own display blocks, no code.** The `blocks` setting maps a name to a
  shell command; the block shows its first line of output, refreshed every
  30 seconds. It lives in your user config only, so a cloned repo can never
  make your session run its commands.
- **Model and effort blocks** that switch when clicked, by running Claude
  Code's own `/model` and `/effort`. The `models` and `efforts` settings list
  what they step through.
- **Readable CLI output.** Every command answers in a line or two for a
  person (`claimed T-001 … it's yours until 14:05`); `--json` prints the data
  for scripts. `view` and `events` stay JSON.
- **Storage blocks from npm.** A block published as a package is found in the
  `node_modules` of the project that holds the board, or any folder above it,
  not only beside modboard. Conditional `exports` and `main` both work.
- **Publishable package**: exports for the contract tests, the engine and the
  file block, so a storage block's own package can test itself with
  `modboard/lib/contract.mjs`.
- **README guide to making your own block**: storage blocks (adapters) step
  by step, with how the version check makes one claim win; display blocks
  from a command or in code. Both code examples run.
- **Diagrams** of how the system fits together and how blocks work, each
  rebuilt from plain text with `node docs/render.mjs`.
- **A live recording** in the README of three real Claude Code sessions
  sharing one board.

### Changed

- **Faster crash recovery.** A registered session that goes silent for
  3 minutes (`BOARD_PRESENCE_MS`) loses its claims, so a killed Claude process
  frees its tasks in 3 minutes instead of 15. Claims and notes count as signs
  of life. An agent that never registered keeps the 15-minute lease.
- **The display speaks plainly.** The band reads "2 tasks waiting · 1 in
  progress", and its alert "T-005 was stopped partway, pick it up". Pane rows
  say who has a task as a sentence ("backend is on it", "frontend stopped
  partway · see its note"), and waiting work splits into "Needs picking up"
  and "Not started". The CLI and tools keep the precise terms agents act on.
- **The band stays on one line at any width.** Blocks narrow, then drop from
  the end, and the summary narrows last, its alert outlasting its counts. It
  leaves room for Claude Code's own `[-]` control at the right end.
- **Usage is coloured by what is left**: green, yellow from 70%, red from 90%.
- **Effort shows the level a session will start on** before its first
  request: `CLAUDE_CODE_EFFORT_LEVEL`, else the model's own `effortLevel` under
  `modelSettings`, else the general `effortLevel`.

### Fixed

- The effort block no longer sticks at `xhigh` (it matched "high" inside it).
- The band no longer runs under Claude Code's `[-]` control.
- A test of silent sessions no longer fails when the test suites run in
  parallel.

## 0.4.0 — 2026-10-12

- **Storage and display become plug-in blocks.** `config.json` names the
  storage block: the built-in file block, a block file beside the board, or a
  package. A block that won't load or is missing a method is refused by name.
  The contract tests move to `lib/contract.mjs` so a block's author can run
  them, and `examples/store-memory.mjs` is a whole block to copy from.
- Display blocks are one file each in `hooks/blocks/`: summary, tasks, usage,
  clock, context and agents, chosen in the `band` and `pane` settings.
- **A calmer display.** A one-line band above the prompt shows only what needs
  you, and disappears when nothing is open. The `/board` pane groups work in
  progress above open work and folds done tasks into a count.

## 0.3.0 — 2026-10-12

- **Session names.** `BOARD_AGENT` names a Claude session on the board. A
  name another live session holds falls back to `name-2`, with a toast.
- **A storage socket.** The rules move into `lib/engine.mjs`, and storage sits
  behind a Store contract: snapshots and all-or-none conditional commits, the
  shape a database can honour in one transaction.
- **Pane blocks**: clock, usage, agents and tasks.

## 0.2.0 — 2026-10-12

Closes three gaps found by testing with live sessions.

- Lost claims go into the ledger as `claim-rejected`, naming the holder.
- `done` needs a `--note` saying how the task was checked, and tasks can carry
  `--accept` criteria.
- A Claude session that ends releases everything it holds, with a handoff.
  The CLI gains `release-all`.

## 0.1.0 — 2026-10-12

- A task board several agents share: one zero-dependency CLI owns the board,
  and a Claude Code mod adds tools, a live pane and lease heartbeats.
- Tested with two live Claude sessions and a shell standing in for Codex: one
  winner per claim, agents claim before editing, handoffs resume, and expired
  leases free the task.

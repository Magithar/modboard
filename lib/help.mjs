// What `board help` says: every command a person or an agent uses, grouped by
// what they are trying to do, each with one line on what it does.
// test/help.test.mjs keeps it the same as the commands and flags there are.

const GROUPS = [
  ['Start here', {
    setup: ['[--dir <project>] [--dry-run | --yes]', 'connect Claude Code, Codex, Claude Desktop and Antigravity'],
    add: ['"<title>" [--accept "how to tell it is done"] [--desc "..."] [--after T-001] [--label kind=bug] [--ring] | --todo "<words>"', 'add a task; --todo adds an item from task.md by its words'],
    list: ['[--all] [--ready] [--label kind=bug]', 'the open tasks; --all adds the done ones'],
    remove: ['<id>', 'take back a task nobody has started'],
    open: ['[--dir <project>] [--print]', 'open the board in your browser, starting it if needed; --print only says its address'],
  }],
  ['Work on a task', {
    claim: ['<id> | --next [--label kind=bug] [--wait 10m] [--lease 1h]', 'take a task; --next takes the first ready one'],
    show: ['<id>', 'a task with its notes and handoffs'],
    note: ['<id> "<text>"', 'record progress; also renews your claim'],
    check: ['<id> "<command>" [--passed]', 'run a check, and record it if it passes'],
    run: ['<id> -- <command>', 'run a long command, keeping your claim'],
    done: ['<id> --note "how you checked it" [--review]', 'finish a task'],
    release: ['<id> --handoff "done X; left Y; see Z"', 'give a task back for the next agent'],
  }],
  ['See what is happening', {
    who: ['<file>', 'which agents changed a file, and on which task'],
    agents: ['', 'which agents are connected'],
    whoami: ['', 'the name the board knows you by'],
    tail: ['[--since <number>]', 'follow the board as it changes'],
    taskfile: ['', "the project's task.md, and which items are on the board"],
    doctor: ['', 'check the board for problems'],
  }],
  ['Make it yours', {
    blocks: ['[--all | on <id> | off <id> | add <name> --run "<command>" [--title ...] [--every 5m] [--secret VAR=name] | remove <name> | network on|off]', 'choose what the board shows'],
    colours: ['[<look> | <role> <colour>]', "the board's look"],
    weather: ['<place> | here | off [--fahrenheit]', 'the weather block'],
    alarm: ['[7:30 [--days daily] | off] [--note "..." [--at 18:00 | --in 20]]', 'set or clear an alarm'],
    timer: ['[<minutes> [--note "..."] | off]', 'the timer every display shares'],
    ring: ['<id> [--off]', 'ring an alarm when a task is done'],
  }],
  ['For agents, apps and scripts', {
    heartbeat: ['[--lease 1h]', 'renew all your claims'],
    'release-all': ['[--handoff "..."] [--session <id>]', 'give back everything you hold'],
    register: ['<name> --session <id>', 'take a name for a session'],
    join: ['<claude|codex|...> --session <id>', 'be named by the board'],
    view: ['', 'every task and live agent, as JSON'],
    events: ['[<number>]', "the board's history, as JSON"],
    where: ['', "the board's folder"],
    launch: ['', "show the board in the Claude desktop app's own browser"],
    antigravity: ['[--dir <project>]', 'install the Antigravity side panel'],
    serve: ['[--open] [--port 4477] [--dir <project>] [--read-only]', "run the board's page until you stop it"],
    mcp: ['[--dir <project>]', 'serve the board to an app over MCP'],
    block: ['list | add <file> [--name <name>] | remove <name>', 'storage blocks: where a board is kept'],
  }],
]
const ALL = Object.assign({}, ...GROUPS.map(([, commands]) => commands))
export const HELPED = Object.keys(ALL)

// How a command is typed, for one missing what it needs.
export const usage = cmd => `usage: board ${cmd} ${ALL[cmd][0]}`.trimEnd()

// Every command, or null for one there is no help on.
export function help(cmd) {
  if (cmd === undefined) {
    const wide = Math.max(...HELPED.map(c => c.length)) + 2
    return [
      'board: one task board for every agent and person on a project',
      ...GROUPS.flatMap(([title, commands]) => ['', title, ...Object.entries(commands).map(([c, [, about]]) => `  ${c.padEnd(wide)}${about}`)]),
      '',
      'board help <command> says how to use one. --json on any command prints data.',
      '--as <name>, or BOARD_AGENT, says who you are.',
    ].join('\n')
  }
  if (!Object.hasOwn(ALL, cmd)) return null
  const [args, about] = ALL[cmd]
  return `board ${cmd}${args ? ` ${args}` : ''}\n  ${about}`
}

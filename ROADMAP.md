# Roadmap

What's planned for modboard, and what's waiting on what. Nothing here is
promised by a date. Shipped work goes in the [changelog](CHANGELOG.md).

## Next

### Limits: a clearer card

The Limits card on the page reads as a list of thin bars. A clearer layout,
with big figures, is drafted and waiting. Its figures are only as fresh as
each agent's last reading: Claude's come from a Claude Code session, Codex's
from its own logs. An old one says `as of 02:04`. Usage elsewhere (claude.ai,
the Claude app) stays out of view: there is no published way to read it.

### New pictures

The pictures in the README and docs show the page and the panel as they were
in 0.17.0, before **+ Add task** moved beside the title and **Release** became
**Put back**. The app screenshots in [docs/HOSTS.md](docs/HOSTS.md) are older still.

## Being considered

- **Urgent tasks first.** A task keeps its priority from your task.md as a label
  (`P0`), but `board claim --next` still takes the lowest ID.
- **Longer titles in a half-width Tasks card.** A finished task's title is cut
  to a word or two there.

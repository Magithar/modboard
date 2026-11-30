# Original live GIF — context script

Source: the latest committed `docs/board-live.gif`, from commit `e291dd894998cdc6d1b74f88131f5ae5d6429013` (Git blob `4281e73aa292bba45df9513d6f853476dfa5779d`). All footage comes from that recording. It plays in order at its original speed. All three sessions stay visible throughout. A thin highlight identifies the relevant pane; no actions are recreated.

| Time | Caption | View |
| --- | --- | --- |
| 0–3s | Three agents. One shared board. Two work on the left. One watches `/board` on the right. | Full recording |
| 3–6.75s | claude 2 claims the task. T-001 · Add a farewell function | claude 2 |
| 6.75–8.75s | Already claimed by claude 2. | claude 3's refused claim |
| 8.75–11s | claude 3 takes another task. T-002 · Add tests | Shared board |
| 11–13.25s | Next: claude 2 starts the README. T-003 · Write a README | claude 2 |
| 13.25–15s | Leave a handoff before stopping. | claude 2's release call |
| 15–19s | The board keeps the handoff. What is done. What is left. Where to continue. | Expanded handoff on the board |
| 19–24s | claude 3 resumes the work. Read the note. Finish the README. Check the tests. | claude 3 |
| 24–29s | Done · 3. All three tasks finished with verification notes. | Shared board |
| 29–32.13s | Put your agents on one board. `npm install -g modboard` → `board setup` | Shared board |

Only the product name and explanatory captions appear over the footage. Production notes and provenance belong in these source files, not in the demo.

## Rebuild

Requires Node, ffmpeg, Chrome and the Git source object above.

```sh
node docs/demo/build.mjs
npm --prefix docs/demo run check
npm --prefix docs/demo run render
```

`build.mjs` restores the exact original GIF from its immutable Git blob, saves `assets/original.gif`, and makes a seekable encoding of that same source for HyperFrames. The full recording remains at its original framing. `source.json` records provenance. `render.mjs` exports the composition and encodes the looping README GIF.

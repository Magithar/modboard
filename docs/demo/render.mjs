// Encode from a clean video master so every GIF frame shares one stable palette.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'modboard-gif-'));
function run(command, args) {
  const result = spawnSync(command, args, {cwd:here, stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited ${result.status}`);
}
try {
  const master = path.join(temp, 'master.mp4');
  run('npx', ['--yes', 'hyperframes@0.10.2', 'render', '.', '--fps', '12', '--output', master]);
  run('ffmpeg', ['-v', 'error', '-y', '-i', master, '-filter_complex',
    '[0:v]split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    '-loop', '0', path.resolve(here, '../board-live.gif')]);
} finally {
  fs.rmSync(temp, {recursive:true, force:true});
}

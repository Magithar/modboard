// Caption the latest committed original GIF; never capture replacement footage.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../..');
const blob='4281e73aa292bba45df9513d6f853476dfa5779d';
const commit='e291dd894998cdc6d1b74f88131f5ae5d6429013';
const run=(cmd,args,options={})=>{const r=spawnSync(cmd,args,{cwd:root,maxBuffer:16*1024*1024,...options});if(r.status!==0)throw Error(`${cmd}: ${r.stderr}`);return r.stdout;};
const original=run('git',['cat-file','blob',blob]);
fs.writeFileSync(path.join(here,'assets/original.gif'),original);
// This is only a seekable encoding of that same GIF for the video renderer.
run('ffmpeg',['-v','error','-y','-i',path.join(here,'assets/original.gif'),'-fps_mode','vfr','-an','-c:v','libx264','-crf','10','-pix_fmt','yuv420p','-vf','pad=1800:896:0:0:color=black','-video_track_timescale','1000',path.join(here,'assets/original-derived.mp4')]);
const source={path:'docs/board-live.gif',commit,gitBlob:blob,sourceDuration:32.13,sourceWidth:1800,sourceHeight:895,note:'All footage comes from this committed GIF. The MP4 is a derived seekable encoding, not another recording.'};
fs.writeFileSync(path.join(here,'source.json'),JSON.stringify(source,null,2)+'\n');
const phases=[
 [0,3,'Three agents. One shared board.','Two work on the left. One watches /board on the right.','wide'],
 [3,3.75,'claude 2 claims the task.','T-001 · Add a farewell function','top'],
 [6.75,2,'Already claimed by claude 2.','','bottom'],
 [8.75,2.25,'claude 3 takes another task.','T-002 · Add tests','board'],
 [11,2.25,'Next: claude 2 starts the README.','T-003 · Write a README','top'],
 [13.25,1.75,'Leave a handoff before stopping.','','top'],
 [15,4,'The board keeps the handoff.','What is done. What is left. Where to continue.','board'],
 [19,5,'claude 3 resumes the work.','Read the note. Finish the README. Check the tests.','bottom'],
 [24,5,'Done · 3','All three tasks finished with verification notes.','board'],
 [29,3.13,'Put your agents on one board.','npm install -g modboard → board setup','board'],
];
const boxes={top:[20,173,870,422],bottom:[20,612,870,421],board:[925,626,840,240]};
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
fs.writeFileSync(path.join(here,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>modBOARD — live demo</title><script src="assets/gsap.min.js"></script><style>*{box-sizing:border-box}html,body{margin:0;background:#121914;color:#f4f3ec;font-family:system-ui,sans-serif}#root{position:relative;width:100%;height:100%;overflow:hidden}header{position:absolute;top:17px;left:40px;font-size:23px;color:#aee6be}.viewport{position:absolute;top:155px;left:0;width:1800px;height:895px;overflow:hidden;background:#0c0c0c}.camera{position:absolute;inset:0;width:1800px;height:895px;transform-origin:0 0}.footage{position:absolute;inset:0;width:1800px;height:895px;object-fit:cover;object-position:top}.focus{position:absolute;border:3px solid #aee6be;border-radius:8px}section.clip{position:absolute;inset:0;pointer-events:none}h1{position:absolute;left:40px;top:52px;margin:0;font-size:43px;line-height:1.15;letter-spacing:-.6px}p{position:absolute;left:40px;top:110px;margin:0;font-size:27px;color:#d1ded4}</style></head><body><main id="root" data-composition-id="main" data-width="1800" data-height="1050" data-duration="32.13"><header><b>modBOARD</b></header><div class="viewport" data-layout-allow-overflow><div class="camera" data-layout-allow-overflow><video class="footage" id="original-recording" src="assets/original-derived.mp4" data-start="0" data-duration="32.13" data-track-index="0" data-layout-allow-overflow muted playsinline></video></div></div>${phases.map(([start,duration,title,caption,focus],i)=>`<section id="context-${i}" class="clip" data-start="${start}" data-duration="${duration}" data-track-index="1"><h1>${esc(title)}</h1>${caption?`<p>${esc(caption)}</p>`:''}${boxes[focus]?`<div class="focus" data-layout-ignore style="left:${boxes[focus][0]}px;top:${boxes[focus][1]}px;width:${boxes[focus][2]}px;height:${boxes[focus][3]}px"></div>`:''}</section>`).join('')}</main><script>const tl=gsap.timeline({paused:true});window.__timelines['main']=tl;</script></body></html>`);
console.log(`Built short captions over the full recording from original Git blob ${blob}; 32.13 seconds.`);

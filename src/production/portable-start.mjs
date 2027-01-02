import {isDeepStrictEqual} from 'node:util';
import {starterMovie} from '../figure/inside-save.mjs';
import {standalone} from '../figure/portable.mjs';
import {levelPlayer} from '../canvas-rehearsal.mjs';
import {levelKind} from '../levels/kinds.mjs';
import {downloadCourse} from '../levels/kit.mjs';
import {downloadRules} from '../rule-lab/kit.mjs';
import {controls} from '../rule-lab/play-page.mjs';
import {places} from '../cels/places.mjs';
import {actions,palettes} from '../cels/study.mjs';
import {raceHTML,walkHTML} from '../landscape/portable.mjs';
import {starterLand} from '../landscape/move-design.mjs';
import {StudioError} from '../studio-fields.mjs';

const names={scroll:'platformer',life:'life-sim',voxel:'voxel-island',shooter:'first-person',runmap:'roguelike',racing:'gate-race'};
const filename=key=>Object.hasOwn(names,key)?names[key]:key;

// Only a server-reconstructed starter can enter the export. Keep even
// the title and the download name independent of the private pitch.
async function packageStarter(stage,preview){
  switch(preview?.kind){
    case 'scene':return ['scene',await starterMovie(stage,preview)];
    case 'level':{
      const player=await levelPlayer(preview.data,levelKind(preview.genre));
      return [filename(preview.genre),player.html];
    }
    case 'rules':return [filename(preview.genre),await standalone('challenge',e=>controls(preview.game,e))];
    case 'landscape':{
      const {file}=starterLand(preview);
      return preview.drive?['race',await raceHTML(file,true)]:['walk',await walkHTML(file,null,true)];
    }
    case 'drawing':{
      const {study}=preview;
      const label=actions[study.kind]+' · '+palettes[study.theme][0]+(study.place?' · '+places[study.place]:'');
      return ['animation',await standalone('cel',e=>`<main data-motion="${e(JSON.stringify(study))}">
        <h1>${e(label)}</h1>
        <canvas role="img" aria-label="${e(label)}"></canvas>
        <section aria-label="Playback">
          <button type="button">Play</button>
          <input type="range" aria-label="Frame" min="0" step="1" value="0">
          <output></output>
        </section>
      </main>`)];
    }
    default:throw new StudioError('Choose a starter from the current idea.');
  }
}

export async function downloadStarter(stage,response,read,type='offline'){
  const preview=read();
  if(type==='godot'&&!['level','rules'].includes(preview.kind))throw new StudioError('Choose a game for Godot.');
  const [kind,html]=await packageStarter(stage,preview);
  function verify(){
    if(!/^[a-z-]{1,32}$/u.test(kind)||!isDeepStrictEqual(preview,read()))throw new StudioError('Reopen this setup before downloading.',409);
  }
  verify();
  if(type==='godot'){
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    if(preview.kind==='rules')return downloadRules(response,preview.game,html,verify);
    return downloadCourse(response,{genre:preview.genre,data:preview.data,created_at:Date.now()},html,verify);
  }
  response.writeHead(200,{'Cache-Control':'private, no-store','Content-Type':'text/html; charset=utf-8',
    'Content-Disposition':'attachment; filename="GameBrain-'+kind+'.html"',
    'Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors 'none'",
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  return response.end(html);
}

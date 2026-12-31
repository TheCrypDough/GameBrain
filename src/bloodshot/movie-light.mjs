import {StudioError} from '../studio-fields.mjs';
import {shotLook} from './shot-color.mjs';
import {colorCube} from '../look/grade.mjs';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';

const whole=s=>typeof s==='string'&&/^(?:0|-?[1-9]\d{0,5})$/u.test(s);

// Derive a placement from the saved picture track. A clip source can occur
// several times. Never key the filter by a source name, path or media ID.
export function movieCorrection(project,{gradeFrame,light,warmth,gradeVersion,saved},{first,until}){
  const invalid=()=>new StudioError('Choose a light or warmth setting and a frame inside this preview.');
  if(!whole(gradeFrame)||+gradeFrame<first||+gradeFrame>=until||
     (gradeVersion!==undefined?saved?.id!==gradeVersion||light!==undefined||warmth!==undefined:
       ![light,warmth].every(whole)||!(+light||+warmth)))
    throw invalid();
  const shot=project.clips.find(c=>c.track===0&&c.at<=+gradeFrame&&+gradeFrame<c.at+c.duration);
  if(!shot)throw invalid();
  let look;
  try{look=gradeVersion!==undefined?saved:shotLook(+light,+warmth);}catch{throw invalid();}
  return {look,start:Math.max(first,shot.at)-first,end:Math.min(until,shot.at+shot.duration)-first};
}

export async function applyMovieLight(dir,{look,start,end},run,signal){
  // Only a Studio-built table and a verified local Bloodshot render enter
  // this second pass. Keep the existing AAC packets and the entire clock.
  await writeFile(join(dir,'trial.cube'),colorCube(look),{flag:'wx',mode:0o600,signal});
  await run(['-v','error','-nostdin','-protocol_whitelist','file','-format_whitelist','mov','-filter_threads','2',
    '-i','review.mp4','-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1',
    '-vf',`lut3d=file=trial.cube:interp=tetrahedral:enable='between(n,${start},${end-1})'`,
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-preset','veryfast','-threads','2',
    // A millisecond movie clock can shave 16 samples from a 24 fps edit.
    '-c:a','copy','-movie_timescale','48000','-movflags','+faststart','trial.mp4']);
}

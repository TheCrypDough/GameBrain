import {fps} from './rehearsal.mjs';

export const millis=frame=>Math.round(frame*1000/fps);

const stamp=n=>new Date(millis(n)).toISOString().slice(11,23);
const caption=value=>value.replace(/\s+/gu,' ').trim().replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function filmCaptions(plan){
  return 'WEBVTT\n\n'+plan.shots.map((s,i)=>`${i+1}\n${stamp(s.start)} --> ${stamp(s.end)}\n`+
    [s.line,s.clue].filter(Boolean).map(caption).join('\n')).join('\n\n')+'\n';
}

import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { crew } from './spare-notes.mjs';

const modules=[
  'spare-clock.mjs','spare-sound.mjs','spare-notes.mjs','spare-props.mjs',
  'spare-cabin.mjs','spare-weather.mjs','spare-coat.mjs','spare-stage.mjs'
];
export const spareModules=Object.freeze([...modules,'spare-player.mjs','spare.css']);
export const spareSeat=id=>crew.some(([role])=>role===id);
const source=file=>new URL(file,import.meta.url);

async function template() {
  const [html,voice]=await Promise.all([readFile(source('spare.html'),'utf8'),readFile(source('spare-wait.wav'))]);
  const hash=createHash('sha256').update(voice).digest('hex');
  if(hash!=='cb146d8c9476aaab84282e4fcc12678080d0336f4ea15b0f464a8949e3ae28e1') {
    throw new Error('Restore the original radio performance for The Spare Set.');
  }
  return html.replace('<!-- voice -->',()=>voice.toString('base64'));
}

// The team path comes only from the matched Studio route. Exports never
// pass through this wrapper and start as a clean rehearsal.
export async function sparePage(projectId,role,canDraft) {
  if(!spareSeat(role)||!/^[0-9a-f-]{36}$/u.test(projectId))throw new Error('Unknown rehearsal.');
  const team='/studio/projects/'+projectId+'/team/';
  return (await template()).replace('./player.css','/cast/spare.css').replace('./scene.mjs','/cast/spare-player.mjs')
    .replace('<!-- studio-navigation -->','<a href="'+team+role+'">← Crew</a>')
    .replace('<!-- studio-handoff -->',canDraft?
      '<a id="draft" data-team="'+team+'">Prepare a draft</a>':
      '<p class="small">Allow Plan for specialist conversations to prepare a project draft.</p>')
    .replace('id="seat"','id="seat" data-role="'+role+'"')
    .replace('<!-- studio-download -->',`<form method="post" action="/studio/spare-set">
      <button>Download offline scene</button><p class="small">One HTML file · No project data</p></form>`);
}

export async function spareFile() {
  const scratch=await mkdtemp(join(tmpdir(),'gamebrain-spare-set-'));
  try {
    const files=[[source('spare.css'),'player.css'],[source('spare-player.mjs'),'scene.mjs'],
      ...modules.map(name=>[source(name),name])];
    const scripts=[];
    await stageThreeFiles(scratch,files,scripts);
    await writeFile(join(scratch,'index.html'),await template());
    const output=await portableWorld({directory:scratch,scratch,modules:scripts,files:[]});
    return await readFile(join(output,'index.html'));
  } finally {
    await rm(scratch,{recursive:true,force:true});
  }
}

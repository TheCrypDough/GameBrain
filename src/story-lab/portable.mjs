import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stageThreeFiles} from '../environment-three.mjs';
import {portableWorld} from '../portable-world.mjs';
import {publicScene} from './scene.mjs';
import {stage} from './page.mjs';
import {pathsPlayer} from './paths-page.mjs';
import {readingPlayer} from './reading-template.mjs';
import {setModules} from './location.mjs';
import {momentContent} from './moment-page.mjs';
import {momentSet} from './moment.mjs';
import {blankOpening} from './first-template.mjs';

export const sceneModules=['rehearsal.mjs','player.mjs','coast.mjs','room.mjs','sound.mjs'];
export const sceneSources=[...sceneModules.map(name=>[name,name]),
  ...setModules.map(name=>['../rooms/'+name+'.mjs',name+'.mjs'])]
  .map(([file,name])=>[new URL(file,import.meta.url),name]);

// The offline editor uses an installed empty form. The approved audience
// player has no editing controls and reads only its separate public payload.
async function pack({title,body,writer=false,content,storyBuild}){
  const scratch=await mkdtemp(join(tmpdir(),'gb-story-'));
  try{
    const reading=storyBuild&&content.passage;
    const entry=reading?'reading-offline.mjs':storyBuild?'paths-offline.mjs':'offline.mjs';
    const paths=[...sceneSources];
    if(writer){
      paths.push(['moment-offline.mjs','moment-offline.mjs']);
      for(const name of ['moment-desk','sketch','scene','draft-file',
        'first-desk','first-controls','first-file','first-look','first-player','first-picture']){
        paths.push([name+'.mjs',name+'.mjs']);
      }
    }else{
      if(storyBuild)paths.push(['path-player.mjs','path-player.mjs']);
      paths.push([entry,'scene.mjs'],['../portable-data.mjs','portable-data.mjs']);
    }
    const modules=[];
    const version=await stageThreeFiles(scratch,paths.map(([file,name])=>[new URL(file,import.meta.url),name]),modules);
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title}</title><link rel="stylesheet" href="./player.css"></head>
      <body class="sl-offline">${body}</body></html>`;
    const css=writer?['stage','moment','moment-offline','first-look']:storyBuild?['stage','paths']:['stage'];
    if(reading)css.push('reading');
    const styles=await Promise.all(css.map(k=>readFile(new URL('./'+k+'.css',import.meta.url),'utf8')));
    await writeFile(join(scratch,'player.css'),styles.join('\n'));
    await writeFile(join(scratch,'index.html'),html);
    if(!writer)await writeFile(join(scratch,'scene.json'),JSON.stringify(content));
    const output=await portableWorld({directory:scratch,scratch,modules,entry:writer?'moment-offline.mjs':'scene.mjs',files:writer?[]:['scene.json']});
    if(storyBuild)return await storyBuild(output,version);
    return await readFile(join(output,'index.html'));
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:3})}
}

function packStory(content,storyBuild){
  const screen=pathsPlayer(content,stage);
  return pack({title:content.passage?'Read, watch and play':'Watch or play',content,
    body:content.passage?readingPlayer(screen):`<main class="sl">${screen}</main>`,storyBuild});
}
export function packPaths(content,webBuilds,retain){
  return packStory(content,(output,version)=>webBuilds.snapshot(output,build=>retain({...build,
    provenance:{source:'story-paths',engine:'three',offlineHtml:true,version}})));
}
export function offlinePaths(content){
  return packStory(content,output=>readFile(join(output,'index.html')));
}

export function offlineScene(scene,location){
  return pack({title:'Story rehearsal',content:publicScene(scene,location),
    body:`<main class="sl"><h1 data-title></h1>${stage(location)}</main>`});
}
export async function offlineDesk(){
  const attr=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const blankPlayer=(await blankOpening()).toString('base64');
  const body=momentContent({offline:true,set:momentSet(),blankPlayer},attr,stage);
  return pack({title:'GameBrain · Rehearse your idea',body:'<main>'+body+'</main>',writer:true});
}

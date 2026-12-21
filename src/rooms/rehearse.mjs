import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { playerScript } from '../portable-world.mjs';

const directory=fileURLToPath(new URL('.',import.meta.url));
const modules=['set-map','editor-checks','frame-budget','rehearse-client','rehearse-draw','rehearse-timing','rehearse-files']
  .map(s=>s+'.mjs');
const hash=text=>createHash('sha256').update(text).digest('base64');
const read=async name=>(await readFile(new URL('./'+name,import.meta.url),'utf8')).replaceAll('\r\n','\n');

export async function rehearsalPage({film,files,stage,plan}){
  const layers=Object.fromEntries(['Shot','Walkthrough','Collision'].map(n=>[n,files['Unreal/Stage/'+n+'.usda'].sha256]));
  const maps=Object.fromEntries(Object.entries(files)
    .filter(([path])=>/^Unreal\/Stage\/maps\/[a-z0-9_-]+\.png$/iu.test(path))
    .map(([path,item])=>[path.split('/').pop(),item.sha256]));
  // Deliberately project only the numeric data needed to draw the plan.
  return studyPage({target:stage.target,layers,maps,...routeData(plan,film)});
}

export function routeData(plan,film){
  return {views:film.frames.length?film.frames:[film.start],
    walls:plan.walls.map(({a,b,thickness,openings})=>({a,b,thickness,openings:openings.map(({kind,width,center})=>({kind,width,center}))})),
    floors:plan.floors.map(({points})=>({points})),
    props:plan.props.map(({at,width,depth,angle})=>({at,width,depth,angle}))};
}

export async function studyPage(study,inspect=false){
  const [html,style,code]=await Promise.all([
    read(inspect?'inspect.html':'rehearse.html'),read('rehearse.css'),
    inspect?playerScript(directory,['set-map.mjs','gate.mjs','inspect-client.mjs'],'inspect-client.mjs'):
      playerScript(directory,modules,'rehearse-client.mjs')]);
  const script=code.replaceAll('\r\n','\n');
  return html.replace('__STYLE__',hash(style)).replace('__SCRIPT__',hash(script))
    .replace('__CSS__',()=>style).replace('__STUDY__',()=>JSON.stringify(study).replaceAll('<','\\u003c'))
    .replace('__JS__',()=>script);
}
